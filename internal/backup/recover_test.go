package backup

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/evenfrank/vpshub/internal/crypto"
	"github.com/evenfrank/vpshub/internal/panelboot"
	"github.com/evenfrank/vpshub/internal/store"
)

func TestRecoverWithKey(t *testing.T) {
	dir := t.TempDir()
	root, _ := os.Getwd()
	mig := filepath.Join(root, "..", "..", "migrations")
	if _, err := os.Stat(mig); err != nil {
		mig = filepath.Join(root, "migrations")
	}
	t.Setenv("VPSHUB_MIGRATIONS", mig)
	db, err := store.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	vault := crypto.NewVault(0)
	svc := New(db, dir, vault)

	vpsID, err := db.CreateVPS(&store.VPS{
		Name: "r1", Host: "10.0.0.1", SSHUser: "root", OpMode: "normal_tasks", Tags: "[]", MaintenanceWins: "[]",
	})
	if err != nil {
		t.Fatal(err)
	}

	salt, err := crypto.NewSalt()
	if err != nil {
		t.Fatal(err)
	}
	kek := crypto.DeriveKEK("original-master-pw", salt)
	defer crypto.Wipe(kek)
	verifier, err := crypto.Encrypt(kek, []byte("vpshub-vault-ok"))
	if err != nil {
		t.Fatal(err)
	}
	rec, hash, recSalt, wrapped, err := crypto.NewRecoveryBundle(kek)
	if err != nil {
		t.Fatal(err)
	}
	if err := db.InitVaultMeta(&store.VaultMeta{
		Salt: salt, Verifier: verifier, RecoveryHash: hash,
		RecoverySalt: recSalt, RecoveryWrappedKEK: wrapped,
	}); err != nil {
		t.Fatal(err)
	}
	ct, err := crypto.Encrypt(kek, []byte("ssh-secret"))
	if err != nil {
		t.Fatal(err)
	}
	if err := db.UpsertCredential(vpsID, "ssh_password", ct); err != nil {
		t.Fatal(err)
	}

	// Also encrypt secrets in providers, websites, and vps.panel_password_enc.
	provNoteCT, err := crypto.Encrypt(kek, []byte("provider-secret"))
	if err != nil {
		t.Fatal(err)
	}
	provID, err := db.CreateProvider(&store.Provider{Name: "P1", PrivateNotesEnc: provNoteCT})
	if err != nil {
		t.Fatal(err)
	}
	webPassCT, err := crypto.Encrypt(kek, []byte("website-secret"))
	if err != nil {
		t.Fatal(err)
	}
	webID, err := db.CreateWebsite(&store.Website{Name: "W1", Domain: "example.com", Status: "active", PanelPasswordEnc: webPassCT})
	if err != nil {
		t.Fatal(err)
	}
	vpsPanelCT, err := crypto.Encrypt(kek, []byte("vps-panel-secret"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`UPDATE vps SET panel_password_enc=? WHERE id=?`, vpsPanelCT, vpsID); err != nil {
		t.Fatal(err)
	}

	newRec, err := svc.RecoverWithKey(rec, "brand-new-master")
	if err != nil {
		t.Fatal(err)
	}
	if newRec == "" || newRec == rec {
		t.Fatal("expected new recovery key")
	}
	if vault.State() != crypto.VaultUnlocked {
		t.Fatalf("want unlocked, got %s", vault.State())
	}

	// Verify all 4 encrypted tables decrypt cleanly under the new KEK.
	pt, err := vault.DecryptSecret(mustCred(t, db))
	if err != nil || string(pt) != "ssh-secret" {
		t.Fatalf("cred %q err=%v", pt, err)
	}
	crypto.Wipe(pt)

	prov, err := db.GetProvider(provID)
	if err != nil {
		t.Fatal(err)
	}
	pt, err = vault.DecryptSecret(prov.PrivateNotesEnc)
	if err != nil || string(pt) != "provider-secret" {
		t.Fatalf("provider notes %q err=%v", pt, err)
	}
	crypto.Wipe(pt)

	web, err := db.GetWebsite(webID)
	if err != nil {
		t.Fatal(err)
	}
	pt, err = vault.DecryptSecret(web.PanelPasswordEnc)
	if err != nil || string(pt) != "website-secret" {
		t.Fatalf("website panel pass %q err=%v", pt, err)
	}
	crypto.Wipe(pt)

	var vpsEnc []byte
	if err := db.QueryRow(`SELECT panel_password_enc FROM vps WHERE id=?`, vpsID).Scan(&vpsEnc); err != nil {
		t.Fatal(err)
	}
	pt, err = vault.DecryptSecret(vpsEnc)
	if err != nil || string(pt) != "vps-panel-secret" {
		t.Fatalf("vps panel pass %q err=%v", pt, err)
	}
	crypto.Wipe(pt)

	if _, err := svc.RecoverWithKey("bogus-key", "another-password"); err == nil {
		t.Fatal("bad recovery should fail")
	}
}

func TestPanelBackupIncludesWALAndRestoresCleanly(t *testing.T) {
	dir := t.TempDir()
	root, _ := os.Getwd()
	mig := filepath.Join(root, "..", "..", "migrations")
	t.Setenv("VPSHUB_MIGRATIONS", mig)
	db, err := store.Open(dir)
	if err != nil {
		t.Fatal(err)
	}

	vault := crypto.NewVault(0)
	salt, _ := crypto.NewSalt()
	vault.Unlock("backup-master-pw-1234", salt)
	svc := New(db, dir, vault)

	// Write data while DB is open in WAL mode (stays in WAL until checkpointed).
	if _, err := db.CreateVPS(&store.VPS{
		Name: "wal-host", Host: "10.9.9.9", SSHUser: "ops", OpMode: "normal_tasks", Tags: "[]", MaintenanceWins: "[]",
	}); err != nil {
		t.Fatal(err)
	}

	bak, err := svc.CreatePanelBackup()
	if err != nil {
		t.Fatal(err)
	}

	// Mutate DB after backup to simulate post-backup drift in WAL.
	if _, err := db.CreateVPS(&store.VPS{
		Name: "after-backup-host", Host: "10.9.9.10", SSHUser: "ops", OpMode: "normal_tasks", Tags: "[]", MaintenanceWins: "[]",
	}); err != nil {
		t.Fatal(err)
	}

	if err := svc.RestorePanelBackup(bak.Path); err != nil {
		t.Fatal(err)
	}
	_ = db.Close()

	// Simulate stale WAL left on disk before ApplyRestoredDB.
	_ = os.WriteFile(filepath.Join(dir, "vpshub.db-wal"), []byte("stale-wal-garbage"), 0o600)
	_ = os.WriteFile(filepath.Join(dir, "vpshub.db-shm"), []byte("stale-shm"), 0o600)

	if err := panelboot.ApplyRestoredDB(dir); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(dir, "vpshub.db-wal")); !os.IsNotExist(err) {
		t.Fatal("stale vpshub.db-wal must be removed on restore")
	}

	reopened, err := store.Open(dir)
	if err != nil {
		t.Fatalf("reopen restored db: %v", err)
	}
	defer reopened.Close()
	list, err := reopened.ListVPS(store.VPSFilter{})
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 1 || list[0].Name != "wal-host" {
		t.Fatalf("expected only wal-host after restore, got %d items", len(list))
	}
}

func mustCred(t *testing.T, db *store.DB) []byte {
	t.Helper()
	creds, err := db.AllCredentialBlobs()
	if err != nil || len(creds) != 1 {
		t.Fatalf("creds: %v %d", err, len(creds))
	}
	return creds[0].Ciphertext
}

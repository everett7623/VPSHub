package auth

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/evenfrank/vpshub/internal/config"
	"github.com/evenfrank/vpshub/internal/store"
)

func openAuthTestDB(t *testing.T) (*Service, *store.DB) {
	t.Helper()
	dir := t.TempDir()
	root, _ := os.Getwd()
	t.Setenv("VPSHUB_MIGRATIONS", filepath.Join(root, "..", "..", "migrations"))
	db, err := store.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return New(db, config.Default()), db
}

func TestViewPasswordLifecycleAndStopLoss(t *testing.T) {
	svc, db := openAuthTestDB(t)
	if svc.ViewPasswordConfigured() {
		t.Fatal("should not be configured initially")
	}
	if err := svc.SetupViewPassword("viewpass1234", false, ""); err != nil {
		t.Fatal(err)
	}
	if !svc.ViewPasswordConfigured() {
		t.Fatal("expected configured")
	}

	tok, err := svc.UnlockViewPassword(1, "10.0.0.5", "viewpass1234")
	if err != nil || tok == "" {
		t.Fatalf("unlock failed: tok=%q err=%v", tok, err)
	}
	// Valid admin+IP should succeed (reusable within 2 min TTL).
	if err := svc.ConsumeViewToken(1, "10.0.0.5", tok); err != nil {
		t.Fatalf("consume valid token failed: %v", err)
	}
	if err := svc.ConsumeViewToken(1, "10.0.0.5", tok); err != nil {
		t.Fatalf("reuse valid token failed: %v", err)
	}
	// Wrong IP or wrong admin must fail.
	if err := svc.ConsumeViewToken(1, "10.0.0.9", tok); err == nil {
		t.Fatal("wrong ip must be rejected")
	}
	if err := svc.ConsumeViewToken(2, "10.0.0.5", tok); err == nil {
		t.Fatal("wrong admin must be rejected")
	}

	// Seed encrypted credentials across tables to verify 5-failure global stop-loss.
	vpsID, err := db.CreateVPS(&store.VPS{
		Name: "v1", Host: "1.1.1.1", SSHUser: "root", OpMode: "normal_tasks", Tags: "[]", MaintenanceWins: "[]",
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := db.UpsertCredential(vpsID, "ssh_password", []byte("cipher")); err != nil {
		t.Fatal(err)
	}
	provID, err := db.CreateProvider(&store.Provider{Name: "P1", PrivateNotesEnc: []byte("p-cipher")})
	if err != nil {
		t.Fatal(err)
	}

	// 5 failures across DIFFERENT IPs must still trigger global stop-loss wipe.
	ips := []string{"1.1.1.1", "2.2.2.2", "3.3.3.3", "4.4.4.4", "5.5.5.5"}
	for _, ip := range ips {
		if _, err := svc.UnlockViewPassword(1, ip, "wrong-password"); err != ErrViewPasswordInvalid {
			t.Fatalf("want ErrViewPasswordInvalid, got %v", err)
		}
	}

	if creds, _ := db.AllCredentialBlobs(); len(creds) != 0 {
		t.Fatalf("expected credentials wiped after 5 fails, got %d", len(creds))
	}
	if p, err := db.GetProvider(provID); err != nil || len(p.PrivateNotesEnc) != 0 {
		t.Fatalf("expected provider private_notes_enc wiped, len=%d err=%v", len(p.PrivateNotesEnc), err)
	}
	// Existing view token must also be invalidated.
	if err := svc.ConsumeViewToken(1, "10.0.0.5", tok); err == nil {
		t.Fatal("view token should be cleared after stop-loss")
	}
	audits, _ := db.ListAuditFiltered(store.AuditFilter{Action: "view_password_wipe", Limit: 5})
	if len(audits) != 1 {
		t.Fatalf("expected view_password_wipe audit entry, got %d", len(audits))
	}
}

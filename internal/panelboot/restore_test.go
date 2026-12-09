package panelboot

import (
	"os"
	"path/filepath"
	"testing"
)

func TestApplyRestoredDB(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "vpshub.db"), []byte("old"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "vpshub.db-wal"), []byte("old-wal"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "vpshub.db-shm"), []byte("old-shm"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "vpshub.db.restored"), []byte("new"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := ApplyRestoredDB(dir); err != nil {
		t.Fatal(err)
	}
	for _, sidecar := range []string{"vpshub.db-wal", "vpshub.db-shm"} {
		if _, err := os.Stat(filepath.Join(dir, sidecar)); !os.IsNotExist(err) {
			t.Fatalf("%s should be removed on restore", sidecar)
		}
	}
	got, err := os.ReadFile(filepath.Join(dir, "vpshub.db"))
	if err != nil || string(got) != "new" {
		t.Fatalf("db=%q err=%v", got, err)
	}
	bak, err := os.ReadFile(filepath.Join(dir, "vpshub.db.bak"))
	if err != nil || string(bak) != "old" {
		t.Fatalf("bak=%q err=%v", bak, err)
	}
	if _, err := os.Stat(filepath.Join(dir, "vpshub.db.restored")); !os.IsNotExist(err) {
		t.Fatal("restored sidecar should be gone")
	}
}

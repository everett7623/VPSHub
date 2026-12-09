package systemd

import (
	"strings"
	"testing"
)

func TestUnitActionAndLogsValidation(t *testing.T) {
	cmd, err := UnitActionCmd("restart", "nginx.service")
	if err != nil || cmd != "systemctl restart nginx.service" {
		t.Fatalf("cmd=%q err=%v", cmd, err)
	}
	if _, err := UnitActionCmd("restart", "nginx;rm -rf /"); err == nil {
		t.Fatal("expected injection unit rejected")
	}
	if _, err := UnitActionCmd("destroy", "nginx.service"); err == nil {
		t.Fatal("expected invalid action rejected")
	}
	lcmd, err := UnitLogsCmd("wg-quick@wg0.service", 100)
	if err != nil || !strings.Contains(lcmd, "journalctl -u wg-quick@wg0.service -n 100") {
		t.Fatalf("lcmd=%q err=%v", lcmd, err)
	}
}

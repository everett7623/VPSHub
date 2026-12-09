package api

import (
	"testing"

	"github.com/evenfrank/vpshub/internal/store"
)

func TestBuildCheckupParsesCollectorDisk(t *testing.T) {
	v := &store.VPS{Name: "web-1", Environment: "production", OpMode: "normal_tasks"}
	payload := map[string]any{
		"disk":             "10485760,9437184,1048576,90%",
		"security_updates": float64(3),
		"loadavg":          "0.25,0.20,0.15",
	}
	findings := buildCheckup(v, payload, true)
	foundDisk := false
	for _, f := range findings {
		if f.ID == "disk_high" {
			foundDisk = true
			if f.Severity != "warning" {
				t.Fatalf("expected warning at 90%%, got %s", f.Severity)
			}
		}
	}
	if !foundDisk {
		t.Fatalf("expected disk_high finding from collector disk string, got %+v", findings)
	}

	payload["disk"] = "10485760,10171187,314573,97%"
	findings = buildCheckup(v, payload, true)
	for _, f := range findings {
		if f.ID == "disk_high" && f.Severity != "critical" {
			t.Fatalf("expected critical at 97%%, got %s", f.Severity)
		}
	}
}

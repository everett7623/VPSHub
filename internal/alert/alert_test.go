package alert

import (
	"bytes"
	"log/slog"
	"strings"
	"testing"

	"github.com/evenfrank/vpshub/internal/config"
)

func TestNotifyEmptyChannelsNoPanic(t *testing.T) {
	s := &Service{Cfg: config.Default(), Log: slog.Default()}
	s.notify("test", "info", "hello", nil)
	s.notify("test", "info", "hello", []string{"webhook"})
}

func TestNotifyRedactsCredentialsAndBadURL(t *testing.T) {
	var buf bytes.Buffer
	log := slog.New(slog.NewJSONHandler(&buf, nil))

	cfg := config.Default()
	cfg.AlertWebhook = "http://127.0.0.1:1/secret-webhook-token-xyz"
	cfg.AlertTelegram = "999999:SUPER_SECRET_BOT_TOKEN"
	cfg.AlertChatID = "12345"

	s := &Service{Cfg: cfg, Log: log}
	// Trigger webhook connection failure
	s.notify("test", "warning", "hello", []string{"webhook"})
	// Trigger malformed webhook URL (must not panic)
	cfg.AlertWebhook = "http://[::1]:badport/another-secret-token"
	s.notify("test", "warning", "hello", []string{"webhook"})
	// Trigger malformed telegram token causing URL parse failure (must not panic or leak)
	cfg.AlertTelegram = "999999:SECRET\nTOKEN"
	s.notify("test", "warning", "hello", []string{"telegram"})

	out := buf.String()
	for _, secret := range []string{"secret-webhook-token-xyz", "SUPER_SECRET_BOT_TOKEN", "another-secret-token", "SECRET\nTOKEN"} {
		if strings.Contains(out, secret) {
			t.Fatalf("alert log leaked secret %q: %s", secret, out)
		}
	}
}

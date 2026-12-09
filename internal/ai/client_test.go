package ai

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestClientDisabledAndAdvise(t *testing.T) {
	c := New(Config{Enabled: false})
	if c.Enabled() {
		t.Fatal("disabled client should report false")
	}
	if _, err := c.Advise(context.Background(), "sys", "usr"); err == nil {
		t.Fatal("expected error when disabled")
	}

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/chat/completions" {
			t.Fatalf("unexpected path %s", r.URL.Path)
		}
		if r.Header.Get("Authorization") != "Bearer test-key" {
			t.Fatalf("missing bearer auth")
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"choices": []map[string]any{
				{"message": map[string]any{"role": "assistant", "content": "建议先执行只读扫描。"}},
			},
		})
	}))
	defer srv.Close()

	c2 := New(Config{Enabled: true, BaseURL: srv.URL, APIKey: "test-key", Model: "test-model"})
	out, err := c2.Advise(context.Background(), "sys", "usr")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(out, "只读扫描") {
		t.Fatalf("unexpected advice: %q", out)
	}
}

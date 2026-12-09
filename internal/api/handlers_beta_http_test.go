package api

import (
	"bytes"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/evenfrank/vpshub/internal/auth"
	"github.com/evenfrank/vpshub/internal/config"
	"github.com/evenfrank/vpshub/internal/crypto"
	"github.com/evenfrank/vpshub/internal/store"
)

func fullTestServer(t *testing.T, mutate func(*config.Config)) (*Server, *store.DB) {
	t.Helper()
	s, db := testAPIServer(t)
	if mutate != nil {
		mutate(s.Cfg)
	}
	s.Auth = auth.New(db, s.Cfg)
	s.Vault = crypto.NewVault(0)
	s.Log = slog.New(slog.NewTextHandler(io.Discard, nil))
	s.WebFS = fstest.MapFS{
		"index.html": {Data: []byte(`<!doctype html><html><head><title>VPSHub</title></head><body></body></html>`)},
	}
	return s, db
}

func TestBasePathInjectsMetaAndRoutesAPI(t *testing.T) {
	s, _ := fullTestServer(t, func(cfg *config.Config) {
		cfg.BasePath = "/h/deadbeef"
	})
	r := s.Router()

	// Root without base_path must return 404.
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 outside base_path, got %d", rec.Code)
	}

	// SPA index under base_path must inject <base> and <meta name="vpshub-base">.
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/h/deadbeef/vps/1", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 under base_path, got %d", rec.Code)
	}
	body := rec.Body.String()
	if !strings.Contains(body, `<base href="/h/deadbeef/" />`) || !strings.Contains(body, `content="/h/deadbeef"`) {
		t.Fatalf("missing injected base_path tags: %s", body)
	}

	// API endpoint under base_path works.
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/h/deadbeef/api/setup/status", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on base_path API, got %d", rec.Code)
	}
}

func TestIPWhitelistBlocksAllAPIRoutes(t *testing.T) {
	s, _ := fullTestServer(t, func(cfg *config.Config) {
		cfg.IPWhitelist = []string{"10.99.0.1"}
	})
	r := s.Router()

	req := httptest.NewRequest(http.MethodGet, "/api/setup/status", nil)
	req.RemoteAddr = "198.51.100.7:54321"
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-whitelisted IP, got %d", rec.Code)
	}

	req2 := httptest.NewRequest(http.MethodGet, "/api/setup/status", nil)
	req2.RemoteAddr = "10.99.0.1:54321"
	rec2 := httptest.NewRecorder()
	r.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusOK {
		t.Fatalf("expected 200 for whitelisted IP, got %d", rec2.Code)
	}
}

func TestTOTPSetupHidesSecretAfterEnabledAndBearerPrecedence(t *testing.T) {
	s, db := fullTestServer(t, nil)
	admin, _, err := s.Auth.Setup("op1", "strongpassword123")
	if err != nil {
		t.Fatal(err)
	}
	if err := db.SetAdminTOTP(admin.ID, admin.TOTPSecretEnc, true); err != nil {
		t.Fatal(err)
	}
	// Create valid session cookie.
	sid := "sess-test-token-123456"
	if err := db.CreateSession(&store.Session{
		ID: sid, AdminID: admin.ID, IP: "127.0.0.1",
		ExpiresAt: admin.CreatedAt.Add(24 * 60 * 60 * 1e9),
	}); err != nil {
		t.Fatal(err)
	}
	r := s.Router()

	// Enabled TOTP must NOT return totp_url.
	req := httptest.NewRequest(http.MethodGet, "/api/totp/setup", nil)
	req.AddCookie(&http.Cookie{Name: sessionCookie, Value: sid})
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
	var out map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	if out["enabled"] != true || out["totp_url"] != "" {
		t.Fatalf("enabled TOTP leaked totp_url: %v", out)
	}

	// Sending invalid Bearer header alongside valid session cookie must fail (no CSRF skip + cookie fallback).
	req2 := httptest.NewRequest(http.MethodPost, "/api/vps", bytes.NewReader([]byte(`{"name":"x","host":"1.2.3.4"}`)))
	req2.Header.Set("Content-Type", "application/json")
	req2.Header.Set("Authorization", "Bearer bogus-token")
	req2.AddCookie(&http.Cookie{Name: sessionCookie, Value: sid})
	rec2 := httptest.NewRecorder()
	r.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 when bogus Bearer paired with cookie, got %d", rec2.Code)
	}
}

func TestRevealVPSCredentialHTTP(t *testing.T) {
	s, db := fullTestServer(t, nil)
	admin, _, err := s.Auth.Setup("op1", "strongpassword123")
	if err != nil {
		t.Fatal(err)
	}
	salt, _ := crypto.NewSalt()
	s.Vault.Unlock("master-vault-password-123", salt)
	vpsID, err := db.CreateVPS(&store.VPS{
		Name: "v1", Host: "10.0.0.8", SSHUser: "ops", OpMode: "normal_tasks", Tags: "[]", MaintenanceWins: "[]",
	})
	if err != nil {
		t.Fatal(err)
	}
	ct, err := s.Vault.EncryptSecret([]byte("super-ssh-pass"))
	if err != nil {
		t.Fatal(err)
	}
	if err := db.UpsertCredential(vpsID, "ssh_password", ct); err != nil {
		t.Fatal(err)
	}
	if err := s.Auth.SetupViewPassword("viewpass1234", false, ""); err != nil {
		t.Fatal(err)
	}
	sid := "sess-reveal-test"
	if err := db.CreateSession(&store.Session{
		ID: sid, AdminID: admin.ID, IP: "127.0.0.1",
		ExpiresAt: admin.CreatedAt.Add(24 * 60 * 60 * 1e9),
	}); err != nil {
		t.Fatal(err)
	}
	r := s.Router()

	// Get CSRF cookie via GET.
	csrfRec := httptest.NewRecorder()
	r.ServeHTTP(csrfRec, httptest.NewRequest(http.MethodGet, "/api/setup/status", nil))
	csrfTok := csrfRec.Header().Get("X-CSRF-Token")

	// Unlock view password.
	uReq := httptest.NewRequest(http.MethodPost, "/api/view-password/unlock", bytes.NewReader([]byte(`{"password":"viewpass1234"}`)))
	uReq.RemoteAddr = "127.0.0.1:12345"
	uReq.Header.Set("Content-Type", "application/json")
	uReq.Header.Set("X-CSRF-Token", csrfTok)
	uReq.AddCookie(&http.Cookie{Name: sessionCookie, Value: sid})
	uReq.AddCookie(&http.Cookie{Name: "csrf_token", Value: csrfTok})
	uRec := httptest.NewRecorder()
	r.ServeHTTP(uRec, uReq)
	if uRec.Code != http.StatusOK {
		t.Fatalf("unlock view password: code=%d body=%s", uRec.Code, uRec.Body.String())
	}
	var uOut map[string]any
	_ = json.Unmarshal(uRec.Body.Bytes(), &uOut)
	viewTok, _ := uOut["view_token"].(string)

	// Reveal VPS credential with view token.
	rReq := httptest.NewRequest(http.MethodPost, "/api/vps/"+itoa64(vpsID)+"/reveal/ssh_password", nil)
	rReq.RemoteAddr = "127.0.0.1:12345"
	rReq.Header.Set("X-CSRF-Token", csrfTok)
	rReq.Header.Set("X-View-Token", viewTok)
	rReq.AddCookie(&http.Cookie{Name: sessionCookie, Value: sid})
	rReq.AddCookie(&http.Cookie{Name: "csrf_token", Value: csrfTok})
	rRec := httptest.NewRecorder()
	r.ServeHTTP(rRec, rReq)
	if rRec.Code != http.StatusOK {
		t.Fatalf("reveal failed: code=%d body=%s", rRec.Code, rRec.Body.String())
	}
	var rOut map[string]any
	_ = json.Unmarshal(rRec.Body.Bytes(), &rOut)
	if rOut["value"] != "super-ssh-pass" {
		t.Fatalf("expected revealed value, got %v", rOut)
	}
}

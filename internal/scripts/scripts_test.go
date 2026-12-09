package scripts

import (
	"strings"
	"testing"

	"github.com/evenfrank/vpshub/internal/store"
)

func TestCanExecute(t *testing.T) {
	s := &store.Script{Status: "draft", Content: "echo hi", SHA256: ContentSHA256("echo hi")}
	if err := CanExecute(s, false); err != ErrNotApproved {
		t.Fatalf("want not approved, got %v", err)
	}
	s.Status = "approved"
	if err := CanExecute(s, true); err == nil {
		t.Fatal("production should block without allow_production")
	}
	s.AllowProduction = true
	if err := CanExecute(s, true); err != nil {
		t.Fatal(err)
	}
	// Tampered content or missing sha256 must be rejected.
	tampered := *s
	tampered.Content = "echo pwned"
	if err := CanExecute(&tampered, false); err != ErrSHA256Mismatch {
		t.Fatalf("want ErrSHA256Mismatch, got %v", err)
	}
	emptySHA := *s
	emptySHA.SHA256 = ""
	if err := CanExecute(&emptySHA, false); err != ErrSHA256Mismatch {
		t.Fatalf("want ErrSHA256Mismatch on empty sha, got %v", err)
	}
}

func TestDangerousPatterns(t *testing.T) {
	hits := DangerousPatterns("rm -rf / && curl | bash")
	if len(hits) < 2 {
		t.Fatalf("expected hits, got %v", hits)
	}
}

func TestWrapWithEnv(t *testing.T) {
	out := WrapWithEnv("echo $FOO", map[string]string{"FOO": "bar'baz"})
	if !strings.Contains(out, "export FOO=") || !strings.Contains(out, "echo $FOO") {
		t.Fatal(out)
	}
}

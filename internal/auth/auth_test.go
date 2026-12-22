package auth_test

import (
	"testing"

	"github.com/dhawalhost/phodnidiaries/internal/auth"
)

func TestPasswordHashAndVerify(t *testing.T) {
	h1, err := auth.HashPassword("masala-chai-2026")
	if err != nil {
		t.Fatal(err)
	}
	h2, err := auth.HashPassword("masala-chai-2026")
	if err != nil {
		t.Fatal(err)
	}
	if h1 == h2 {
		t.Fatal("expected random salt to produce distinct hashes")
	}
	if !auth.VerifyPassword("masala-chai-2026", h1) {
		t.Fatal("expected valid password to verify")
	}
	if auth.VerifyPassword("wrong-password", h1) {
		t.Fatal("expected wrong password to fail verification")
	}
	if auth.VerifyPassword("masala-chai-2026", "invalid-format") {
		t.Fatal("expected tampered hash format to fail")
	}
	if _, err := auth.HashPassword("short"); err == nil {
		t.Fatal("expected short password rejection")
	}
}

func TestSessionTokenAndEmailValidation(t *testing.T) {
	raw, digest, err := auth.NewSessionToken()
	if err != nil {
		t.Fatal(err)
	}
	if raw == "" || digest == "" || raw == digest {
		t.Fatal("expected non-empty distinct raw token and SHA-256 digest")
	}
	if auth.HashToken(raw) != digest {
		t.Fatal("expected HashToken(raw) to match digest")
	}
	if err := auth.ValidateEmail("Dhawal@Example.com"); err != nil {
		t.Fatalf("expected valid email, got %v", err)
	}
	for _, bad := range []string{"", "not-an-email", "a@b", "bad email@example.com"} {
		if err := auth.ValidateEmail(bad); err == nil {
			t.Fatalf("expected invalid email error for %q", bad)
		}
	}
}

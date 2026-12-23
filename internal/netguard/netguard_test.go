package netguard

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"testing"
	"time"
)

func TestIsPublic(t *testing.T) {
	blocked := []string{
		"127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "0.0.0.0",
		"100.64.0.1", "::1", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "::ffff:169.254.169.254",
		"224.0.0.1", "255.255.255.255", "64:ff9b::a00:1",
	}
	for _, s := range blocked {
		if IsPublic(netip.MustParseAddr(s)) {
			t.Errorf("%s should be blocked", s)
		}
	}
	for _, s := range []string{"8.8.8.8", "1.1.1.1", "142.250.183.14", "2606:4700:4700::1111"} {
		if !IsPublic(netip.MustParseAddr(s)) {
			t.Errorf("%s should be allowed", s)
		}
	}
}

func TestCheckURL(t *testing.T) {
	for _, bad := range []string{"file:///etc/passwd", "gopher://x", "ftp://example.com", "http://user:pw@example.com", "http://"} {
		if CheckURL(bad) == nil {
			t.Errorf("%q should be rejected", bad)
		}
	}
	if err := CheckURL("https://www.example.com/recipe"); err != nil {
		t.Errorf("valid URL rejected: %v", err)
	}
}

func TestClientRefusesLoopback(t *testing.T) {
	hit := false
	ts := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { hit = true }))
	defer ts.Close()

	_, err := NewClient(2*time.Second, false).Get(ts.URL)
	if err == nil || !errors.Is(err, ErrBlocked) {
		t.Fatalf("expected ErrBlocked, got %v", err)
	}
	if hit {
		t.Fatal("request reached the loopback server")
	}

	// Local development can opt in.
	resp, err := NewClient(2*time.Second, true).Get(ts.URL)
	if err != nil {
		t.Fatalf("allowPrivate client failed: %v", err)
	}
	resp.Body.Close()
}

func TestRedirectToInternalIsRefused(t *testing.T) {
	// A public page that redirects inward is still refused at connect time; here we
	// check the scheme guard on redirects.
	c := NewClient(2*time.Second, true)
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "file:///etc/passwd", http.StatusFound)
	}))
	defer ts.Close()
	if _, err := c.Get(ts.URL); err == nil {
		t.Fatal("redirect to file:// should fail")
	}
}

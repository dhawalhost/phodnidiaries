package bridge_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/dhawalhost/phodnidiaries/internal/bridge"
)

func TestBridgeHealthAndCORS(t *testing.T) {
	h := bridge.NewHandler("phb_secret", nil, func() []string {
		return []string{"claude", "gemini"}
	})

	// Preflight OPTIONS with Chrome Private Network Access header
	optReq := httptest.NewRequest(http.MethodOptions, "/structure", nil)
	optReq.Header.Set("Origin", "https://phodnidiaries.com")
	optRec := httptest.NewRecorder()
	h.ServeHTTP(optRec, optReq)
	if optRec.Code != http.StatusNoContent {
		t.Fatalf("expected 204 for OPTIONS, got %d", optRec.Code)
	}
	if got := optRec.Header().Get("Access-Control-Allow-Origin"); got != "https://phodnidiaries.com" {
		t.Fatalf("unexpected ACAO header: %q", got)
	}
	if got := optRec.Header().Get("Access-Control-Allow-Private-Network"); got != "true" {
		t.Fatalf("expected Access-Control-Allow-Private-Network: true, got %q", got)
	}

	// GET /health
	hReq := httptest.NewRequest(http.MethodGet, "/health", nil)
	hRec := httptest.NewRecorder()
	h.ServeHTTP(hRec, hReq)
	if hRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for /health, got %d", hRec.Code)
	}
	if !strings.Contains(hRec.Body.String(), `"claude"`) || !strings.Contains(hRec.Body.String(), `"gemini"`) {
		t.Fatalf("unexpected /health payload: %s", hRec.Body.String())
	}
}

func TestBridgeStructureAuthAndSuccess(t *testing.T) {
	h := bridge.NewHandler("phb_secret", func(_ context.Context, cli, raw string) (string, error) {
		return `{"title":{"en":"Test","hi":"टेस्ट"}}`, nil
	}, func() []string {
		return []string{"claude"}
	})

	body := bytes.NewBufferString(`{"cli":"claude","rawText":"Dal recipe"}`)
	unauthReq := httptest.NewRequest(http.MethodPost, "/structure", body)
	unauthRec := httptest.NewRecorder()
	h.ServeHTTP(unauthRec, unauthReq)
	if unauthRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 without token, got %d", unauthRec.Code)
	}

	badReq := httptest.NewRequest(http.MethodPost, "/structure", bytes.NewBufferString(`{"cli":"claude","rawText":"Dal"}`))
	badReq.Header.Set("Authorization", "Bearer wrong")
	badRec := httptest.NewRecorder()
	h.ServeHTTP(badRec, badReq)
	if badRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 with wrong token, got %d", badRec.Code)
	}

	okReq := httptest.NewRequest(http.MethodPost, "/structure", bytes.NewBufferString(`{"cli":"claude","rawText":"Dal"}`))
	okReq.Header.Set("Authorization", "Bearer phb_secret")
	okRec := httptest.NewRecorder()
	h.ServeHTTP(okRec, okReq)
	if okRec.Code != http.StatusOK {
		t.Fatalf("expected 200 with valid token, got %d: %s", okRec.Code, okRec.Body.String())
	}
	var resp struct {
		CLI     string `json:"cli"`
		RawJSON string `json:"rawJson"`
	}
	if err := json.Unmarshal(okRec.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	if resp.CLI != "claude" || !strings.Contains(resp.RawJSON, `"Test"`) {
		t.Fatalf("unexpected response: %+v", resp)
	}
}

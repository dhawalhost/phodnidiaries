package connectors_test

import (
	"context"
	"errors"
	"testing"

	"github.com/dhawalhost/phodnidiaries/internal/connectors"
)

func TestParseClaudeAuthStatus(t *testing.T) {
	ok, detail := connectors.ParseClaudeAuthStatus("\r\n{\"loggedIn\":true,\"authMethod\":\"claudeai\",\"email\":\"cook@example.com\"}\r\n")
	if !ok {
		t.Fatalf("expected loggedIn=true, got detail=%q", detail)
	}
	if detail == "" || detail == "Not signed in" {
		t.Fatalf("unexpected detail: %q", detail)
	}

	ok, detail = connectors.ParseClaudeAuthStatus(`{"loggedIn":false,"authMethod":"none"}`)
	if ok || detail != "Not signed in" {
		t.Fatalf("expected loggedIn=false, got ok=%v detail=%q", ok, detail)
	}
}

func TestParseCursorAndCodexStatus(t *testing.T) {
	if ok, _ := connectors.ParseCursorStatus("Tip: agent\nNot logged in\n", nil); ok {
		t.Fatal("expected cursor Not logged in to be false")
	}
	if ok, detail := connectors.ParseCursorStatus("Logged in as cook@example.com", nil); !ok || detail == "" {
		t.Fatalf("expected cursor logged in, got ok=%v detail=%q", ok, detail)
	}
	if ok, _ := connectors.ParseCodexStatus("Not logged in", nil); ok {
		t.Fatal("expected codex Not logged in to be false")
	}
	if ok, _ := connectors.ParseCodexStatus("Logged in", errors.New("exit 1")); ok {
		t.Fatal("expected codex error to be false")
	}
	if ok, _ := connectors.ParseCodexStatus("Logged in using ChatGPT", nil); !ok {
		t.Fatal("expected codex logged in to be true")
	}
}

func TestExtractLoginDetails(t *testing.T) {
	sample := "Open your browser to https://auth.openai.com/device and enter code ABCD-1234."
	url, code := connectors.ExtractLoginDetails(sample)
	if url != "https://auth.openai.com/device" {
		t.Fatalf("unexpected url: %q", url)
	}
	if code != "ABCD-1234" {
		t.Fatalf("unexpected device code: %q", code)
	}
}

func TestManagerDisabledAndUnknown(t *testing.T) {
	m := connectors.New(false)
	if _, err := m.StartLogin("claude"); !errors.Is(err, connectors.ErrDisabled) {
		t.Fatalf("expected ErrDisabled, got %v", err)
	}
	if err := m.Disconnect(context.Background(), "claude"); !errors.Is(err, connectors.ErrDisabled) {
		t.Fatalf("expected ErrDisabled on disconnect, got %v", err)
	}

	enabled := connectors.New(true)
	if _, err := enabled.StartLogin("does-not-exist"); !errors.Is(err, connectors.ErrUnknown) {
		t.Fatalf("expected ErrUnknown, got %v", err)
	}
	if _, err := enabled.Test(context.Background(), "does-not-exist"); !errors.Is(err, connectors.ErrUnknown) {
		t.Fatalf("expected ErrUnknown on test, got %v", err)
	}
}

func TestSubmitCodeErrors(t *testing.T) {
	disabled := connectors.New(false)
	if _, _, _, err := disabled.SubmitCode(context.Background(), "claude", "abc"); !errors.Is(err, connectors.ErrDisabled) {
		t.Fatalf("expected ErrDisabled, got %v", err)
	}

	enabled := connectors.New(true)
	if enabled.HasActiveLogin("claude") {
		t.Fatal("expected no active login initially")
	}
	if _, _, _, err := enabled.SubmitCode(context.Background(), "does-not-exist", "abc"); !errors.Is(err, connectors.ErrUnknown) {
		t.Fatalf("expected ErrUnknown, got %v", err)
	}
	if _, _, _, err := enabled.SubmitCode(context.Background(), "claude", "   "); err == nil {
		t.Fatal("expected error for empty code")
	}
	if _, _, active, err := enabled.SubmitCode(context.Background(), "claude", "abc#state"); !errors.Is(err, connectors.ErrNoActiveLogin) || active {
		t.Fatalf("expected ErrNoActiveLogin and active=false, got err=%v active=%v", err, active)
	}
}

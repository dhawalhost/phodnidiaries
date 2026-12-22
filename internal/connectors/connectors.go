package connectors

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

var (
	// ErrDisabled is returned when local CLI connectors are disabled on this server.
	ErrDisabled = errors.New("local CLI connectors are disabled on this server (set ENABLE_LOCAL_CLI=true)")
	// ErrUnknown is returned for any connector ID outside the allowlist.
	ErrUnknown = errors.New("unknown connector")
)

var (
	urlRe        = regexp.MustCompile(`https://[^\s"'<>)\]]+`)
	deviceCodeRe = regexp.MustCompile(`\b[A-Z0-9]{4}-[A-Z0-9]{4}\b`)
)

// ConnectorInfo describes an official local subscription CLI connector.
type ConnectorInfo struct {
	ID               string `json:"id"`
	Name             string `json:"name"`
	Plan             string `json:"plan"`
	Installed        bool   `json:"installed"`
	Version          string `json:"version"`
	Authenticated    bool   `json:"authenticated"`
	AuthDetail       string `json:"authDetail"`
	SupportsWebLogin bool   `json:"supportsWebLogin"`
	SupportsLogout   bool   `json:"supportsLogout"`
	InstallCmd       string `json:"installCmd"`
	LoginCmd         string `json:"loginCmd"`
}

// LoginSession describes an initiated official CLI OAuth sign-in flow.
type LoginSession struct {
	ConnectorID string `json:"connectorId"`
	Started     bool   `json:"started"`
	AuthURL     string `json:"authUrl,omitempty"`
	DeviceCode  string `json:"deviceCode,omitempty"`
	Message     string `json:"message"`
	Output      string `json:"output,omitempty"`
}

type spec struct {
	id               string
	name             string
	plan             string
	supportsWebLogin bool
	supportsLogout   bool
	installCmd       string
	loginCmd         string
}

var catalog = []spec{
	{
		id:               "claude",
		name:             "Claude Code",
		plan:             "Claude Pro / Max",
		supportsWebLogin: true,
		supportsLogout:   true,
		installCmd:       "npm install -g @anthropic-ai/claude-code",
		loginCmd:         "claude auth login --claudeai",
	},
	{
		id:               "gemini",
		name:             "Gemini CLI",
		plan:             "Google AI",
		supportsWebLogin: false,
		supportsLogout:   false,
		installCmd:       "npm install -g @google/gemini-cli",
		loginCmd:         "gemini",
	},
	{
		id:               "cursor-agent",
		name:             "Cursor Agent",
		plan:             "Cursor Pro",
		supportsWebLogin: true,
		supportsLogout:   true,
		installCmd:       "curl https://cursor.com/install -fsS | bash",
		loginCmd:         "cursor-agent login",
	},
	{
		id:               "codex",
		name:             "OpenAI Codex",
		plan:             "ChatGPT Plus / Pro",
		supportsWebLogin: true,
		supportsLogout:   true,
		installCmd:       "npm install -g @openai/codex",
		loginCmd:         "codex login --device-auth",
	},
	{
		id:               "agy",
		name:             "Antigravity CLI",
		plan:             "Antigravity",
		supportsWebLogin: false,
		supportsLogout:   false,
		installCmd:       "See https://antigravity.google/docs/cli",
		loginCmd:         "agy",
	},
	{
		id:               "grok",
		name:             "Grok CLI",
		plan:             "SuperGrok",
		supportsWebLogin: false,
		supportsLogout:   false,
		installCmd:       "Install official Grok CLI on PATH",
		loginCmd:         "grok",
	},
}

func findSpec(id string) (spec, bool) {
	for _, s := range catalog {
		if s.id == id {
			return s, true
		}
	}
	return spec{}, false
}

// Manager manages official first-party subscription CLI connectors without touching raw tokens.
type Manager struct {
	enabled      bool
	mu           sync.Mutex
	activeLogins map[string]context.CancelFunc

	lookPath func(file string) (string, error)
	execCmd  func(ctx context.Context, name string, args ...string) ([]byte, error)
	homeDir  func() (string, error)
}

// New creates a connector Manager. enabled should mirror ENABLE_LOCAL_CLI.
func New(enabled bool) *Manager {
	return &Manager{
		enabled:      enabled,
		activeLogins: make(map[string]context.CancelFunc),
		lookPath:     exec.LookPath,
		execCmd: func(ctx context.Context, name string, args ...string) ([]byte, error) {
			return exec.CommandContext(ctx, name, args...).CombinedOutput()
		},
		homeDir: os.UserHomeDir,
	}
}

// Enabled reports whether local CLI connectors are enabled.
func (m *Manager) Enabled() bool {
	return m.enabled
}

// List inspects all allowlisted subscription CLI connectors concurrently.
func (m *Manager) List(ctx context.Context) []ConnectorInfo {
	out := make([]ConnectorInfo, len(catalog))
	var wg sync.WaitGroup
	for i, sp := range catalog {
		wg.Add(1)
		go func(idx int, s spec) {
			defer wg.Done()
			out[idx] = m.probe(ctx, s)
		}(i, sp)
	}
	wg.Wait()
	return out
}

// Test refreshes and returns status for a single connector.
func (m *Manager) Test(ctx context.Context, id string) (ConnectorInfo, error) {
	sp, ok := findSpec(id)
	if !ok {
		return ConnectorInfo{}, ErrUnknown
	}
	return m.probe(ctx, sp), nil
}

func (m *Manager) probe(ctx context.Context, s spec) ConnectorInfo {
	info := ConnectorInfo{
		ID:               s.id,
		Name:             s.name,
		Plan:             s.plan,
		SupportsWebLogin: s.supportsWebLogin,
		SupportsLogout:   s.supportsLogout,
		InstallCmd:       s.installCmd,
		LoginCmd:         s.loginCmd,
		AuthDetail:       "Not installed",
	}

	if !m.enabled {
		info.AuthDetail = "Local CLI connectors disabled"
		return info
	}

	binPath, err := m.lookPath(s.id)
	if err != nil {
		return info
	}
	info.Installed = true

	// Version probe (best effort, short timeout).
	vCtx, vCancel := context.WithTimeout(ctx, 4*time.Second)
	if vOut, vErr := m.execCmd(vCtx, binPath, "--version"); vErr == nil {
		info.Version = firstLine(string(vOut))
	}
	vCancel()

	// Auth status probe via official status commands or non-secret file existence.
	sCtx, sCancel := context.WithTimeout(ctx, 4*time.Second)
	defer sCancel()

	switch s.id {
	case "claude":
		out, _ := m.execCmd(sCtx, binPath, "auth", "status")
		info.Authenticated, info.AuthDetail = ParseClaudeAuthStatus(string(out))
	case "cursor-agent":
		out, err := m.execCmd(sCtx, binPath, "status")
		info.Authenticated, info.AuthDetail = ParseCursorStatus(string(out), err)
	case "codex":
		out, err := m.execCmd(sCtx, binPath, "login", "status")
		info.Authenticated, info.AuthDetail = ParseCodexStatus(string(out), err)
	case "gemini":
		info.Authenticated, info.AuthDetail = m.probeGeminiAuth()
	default:
		info.Authenticated = false
		info.AuthDetail = "Installed on PATH — click Test to verify"
	}

	return info
}

func (m *Manager) probeGeminiAuth() (bool, string) {
	if strings.TrimSpace(os.Getenv("GEMINI_API_KEY")) != "" {
		return true, "Configured via GEMINI_API_KEY"
	}
	home, err := m.homeDir()
	if err == nil && home != "" {
		for _, rel := range []string{".gemini/oauth_creds.json", ".gemini/google_accounts.json"} {
			if st, statErr := os.Stat(filepath.Join(home, rel)); statErr == nil && !st.IsDir() {
				return true, "Signed in locally (Google AI)"
			}
		}
	}
	return false, "Sign in via terminal: gemini"
}

// ParseClaudeAuthStatus parses the JSON output of `claude auth status`.
func ParseClaudeAuthStatus(raw string) (bool, string) {
	start := strings.Index(raw, "{")
	end := strings.LastIndex(raw, "}")
	if start >= 0 && end > start {
		var status struct {
			LoggedIn   bool   `json:"loggedIn"`
			AuthMethod string `json:"authMethod"`
			Email      string `json:"email"`
		}
		if err := json.Unmarshal([]byte(raw[start:end+1]), &status); err == nil {
			if status.LoggedIn {
				detail := "Logged in"
				if status.AuthMethod != "" && status.AuthMethod != "none" {
					detail += " (" + status.AuthMethod + ")"
				}
				if status.Email != "" {
					detail += " · " + status.Email
				}
				return true, detail
			}
			return false, "Not signed in"
		}
	}
	return false, "Not signed in"
}

// ParseCursorStatus parses the output of `cursor-agent status`.
func ParseCursorStatus(raw string, err error) (bool, string) {
	lower := strings.ToLower(raw)
	if err != nil || strings.Contains(lower, "not logged in") || strings.Contains(lower, "please log in") {
		return false, "Not signed in"
	}
	line := firstLine(raw)
	if line == "" {
		return true, "Logged in"
	}
	return true, line
}

// ParseCodexStatus parses the output of `codex login status`.
func ParseCodexStatus(raw string, err error) (bool, string) {
	lower := strings.ToLower(raw)
	if err != nil || strings.Contains(lower, "not logged in") {
		return false, "Not signed in"
	}
	line := firstLine(raw)
	if line == "" {
		return true, "Logged in"
	}
	return true, line
}

// ExtractLoginDetails extracts the first official HTTPS sign-in URL and optional device code from CLI output.
func ExtractLoginDetails(output string) (authURL, deviceCode string) {
	if u := urlRe.FindString(output); u != "" {
		authURL = strings.TrimRight(u, ".,;:")
	}
	if c := deviceCodeRe.FindString(output); c != "" {
		deviceCode = c
	}
	return authURL, deviceCode
}

// StartLogin launches the official CLI OAuth sign-in flow headlessly and returns the sign-in URL if printed.
func (m *Manager) StartLogin(id string) (LoginSession, error) {
	if !m.enabled {
		return LoginSession{}, ErrDisabled
	}
	sp, ok := findSpec(id)
	if !ok {
		return LoginSession{}, ErrUnknown
	}
	binPath, err := m.lookPath(id)
	if err != nil {
		return LoginSession{}, fmt.Errorf("%s is not installed on PATH", sp.name)
	}

	var args []string
	switch id {
	case "claude":
		args = []string{"auth", "login", "--claudeai"}
	case "cursor-agent":
		args = []string{"login"}
	case "codex":
		args = []string{"login", "--device-auth"}
	default:
		return LoginSession{
			ConnectorID: id,
			Started:     false,
			Message:     fmt.Sprintf("Run '%s' in your terminal to sign in.", sp.loginCmd),
		}, nil
	}

	m.cancelLogin(id)

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
	cmd := exec.CommandContext(ctx, binPath, args...)
	// Prevent headless Raspberry Pi or background server from crashing on GUI browser launch.
	cmd.Env = append(os.Environ(), "NO_OPEN_BROWSER=1", "BROWSER=echo")

	stdout, err := cmd.StdoutPipe()
	if err != nil {
		cancel()
		return LoginSession{}, err
	}
	cmd.Stderr = cmd.Stdout

	if err := cmd.Start(); err != nil {
		cancel()
		return LoginSession{}, fmt.Errorf("failed to start %s login: %w", sp.name, err)
	}

	m.mu.Lock()
	m.activeLogins[id] = cancel
	m.mu.Unlock()

	linesCh := make(chan string, 64)
	go func() {
		defer close(linesCh)
		scanner := bufio.NewScanner(io.LimitReader(stdout, 64*1024))
		for scanner.Scan() {
			linesCh <- scanner.Text()
		}
	}()

	go func() {
		_ = cmd.Wait()
		cancel()
		m.mu.Lock()
		delete(m.activeLogins, id)
		m.mu.Unlock()
	}()

	// Wait up to 3.5s to capture the official OAuth URL / device code printed by the CLI.
	var collected []string
	var authURL, deviceCode string
	deadline := time.NewTimer(3500 * time.Millisecond)
	defer deadline.Stop()

loop:
	for {
		select {
		case line, ok := <-linesCh:
			if !ok {
				break loop
			}
			collected = append(collected, line)
			joined := strings.Join(collected, "\n")
			authURL, deviceCode = ExtractLoginDetails(joined)
			if authURL != "" && (id != "codex" || deviceCode != "") {
				break loop
			}
		case <-deadline.C:
			break loop
		}
	}

	joined := strings.TrimSpace(strings.Join(collected, "\n"))
	msg := "Waiting for sign-in to complete in your browser..."
	if authURL == "" {
		msg = fmt.Sprintf("Login started. If no link appeared, run '%s' in your terminal.", sp.loginCmd)
	}
	return LoginSession{
		ConnectorID: id,
		Started:     true,
		AuthURL:     authURL,
		DeviceCode:  deviceCode,
		Message:     msg,
		Output:      joined,
	}, nil
}

// Disconnect cancels any pending login and runs the official CLI logout command.
func (m *Manager) Disconnect(ctx context.Context, id string) error {
	if !m.enabled {
		return ErrDisabled
	}
	sp, ok := findSpec(id)
	if !ok {
		return ErrUnknown
	}
	m.cancelLogin(id)

	binPath, err := m.lookPath(id)
	if err != nil {
		return fmt.Errorf("%s is not installed on PATH", sp.name)
	}
	var args []string
	switch id {
	case "claude":
		args = []string{"auth", "logout"}
	case "cursor-agent":
		args = []string{"logout"}
	case "codex":
		args = []string{"logout"}
	default:
		return fmt.Errorf("%s does not support automatic logout", sp.name)
	}
	lCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if out, err := m.execCmd(lCtx, binPath, args...); err != nil {
		return fmt.Errorf("logout failed: %s", strings.TrimSpace(string(out)))
	}
	return nil
}

func (m *Manager) cancelLogin(id string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if cancel, ok := m.activeLogins[id]; ok {
		cancel()
		delete(m.activeLogins, id)
	}
}

func firstLine(s string) string {
	for _, line := range strings.Split(strings.ReplaceAll(s, "\r\n", "\n"), "\n") {
		t := strings.TrimSpace(line)
		if t != "" {
			return t
		}
	}
	return ""
}

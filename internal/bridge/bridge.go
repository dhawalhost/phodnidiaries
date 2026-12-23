package bridge

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/dhawalhost/phodnidiaries/internal/importer"
)

// Runner invokes a subscription CLI and returns raw stdout JSON.
type Runner func(ctx context.Context, cliName, rawText string) (string, error)

// Detector returns the allowlisted subscription CLIs installed on PATH.
type Detector func() []string

// NewHandler constructs the localhost companion bridge HTTP handler.
// Every mutating endpoint requires Authorization: Bearer <token>.
func NewHandler(token string, runner Runner, detect Detector) http.Handler {
	if runner == nil {
		runner = importer.RunSubscriptionCLI
	}
	if detect == nil {
		detect = importer.DetectInstalledCLIs
	}
	mux := http.NewServeMux()

	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		clis := detect()
		if clis == nil {
			clis = []string{}
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":   true,
			"clis": clis,
		})
	})

	mux.HandleFunc("POST /structure", func(w http.ResponseWriter, r *http.Request) {
		if !validBearer(r.Header.Get("Authorization"), token) {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid or missing bridge pairing token"})
			return
		}
		var req struct {
			CLI     string `json:"cli"`
			RawText string `json:"rawText"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 2<<20)).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON request body"})
			return
		}
		req.CLI = strings.TrimSpace(req.CLI)
		if req.CLI == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "cli is required"})
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 90*time.Second)
		defer cancel()
		out, err := runner(ctx, req.CLI, req.RawText)
		if err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{
			"cli":     req.CLI,
			"rawJson": out,
		})
	})

	return withCORS(mux)
}

func validBearer(header, token string) bool {
	if token == "" {
		return false
	}
	const prefix = "Bearer "
	if !strings.HasPrefix(header, prefix) {
		return false
	}
	got := strings.TrimSpace(strings.TrimPrefix(header, prefix))
	return subtle.ConstantTimeCompare([]byte(got), []byte(token)) == 1
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin == "" {
			origin = "*"
		}
		w.Header().Set("Access-Control-Allow-Origin", origin)
		w.Header().Set("Vary", "Origin")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		// Allow Chromium Private Network Access (https://phodnidiaries.com -> http://127.0.0.1:43115).
		w.Header().Set("Access-Control-Allow-Private-Network", "true")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// GenerateToken returns a random pairing token prefixed with phb_.
func GenerateToken() string {
	b := make([]byte, 12)
	_, _ = rand.Read(b)
	return "phb_" + hex.EncodeToString(b)
}

// Run starts the localhost-only companion bridge on 127.0.0.1:<port>.
func Run(port, token string) error {
	if strings.TrimSpace(port) == "" {
		port = "43115"
	}
	if strings.TrimSpace(token) == "" {
		token = GenerateToken()
	}
	clis := importer.DetectInstalledCLIs()
	addr := "127.0.0.1:" + strings.TrimSpace(port)

	srv := &http.Server{
		Addr:              addr,
		Handler:           NewHandler(token, nil, nil),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      120 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	log.Printf("Phodni Diaries Local Subscription-AI Bridge listening on http://%s", addr)
	log.Printf("Pairing token (paste into Profile -> Subscription CLI -> Local Bridge): %s", token)
	if len(clis) == 0 {
		log.Printf("Detected subscription CLIs: none (install claude, codex, gemini, cursor-agent, agy, or grok)")
	} else {
		log.Printf("Detected subscription CLIs: %s", strings.Join(clis, ", "))
	}
	log.Printf("Security: bound strictly to 127.0.0.1; requests require the pairing token above.")

	go func() {
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("bridge server failed: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	<-stop

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return srv.Shutdown(ctx)
}

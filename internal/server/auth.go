package server

import (
	"errors"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/dhawalhost/phodnidiaries/internal/auth"
	"github.com/dhawalhost/phodnidiaries/internal/model"
	"github.com/dhawalhost/phodnidiaries/internal/store"
)

type rateLimiter struct {
	mu     sync.Mutex
	hits   map[string][]time.Time
	limit  int
	window time.Duration
}

func newRateLimiter(limit int, window time.Duration) *rateLimiter {
	return &rateLimiter{
		hits:   make(map[string][]time.Time),
		limit:  limit,
		window: window,
	}
}

func (rl *rateLimiter) allow(key string) bool {
	rl.mu.Lock()
	defer rl.mu.Unlock()
	now := time.Now().UTC()
	cutoff := now.Add(-rl.window)
	prev := rl.hits[key]
	kept := prev[:0]
	for _, ts := range prev {
		if ts.After(cutoff) {
			kept = append(kept, ts)
		}
	}
	if len(kept) >= rl.limit {
		rl.hits[key] = kept
		return false
	}
	rl.hits[key] = append(kept, now)
	return true
}

func clientIP(r *http.Request) string {
	if xf := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xf != "" {
		if i := strings.Index(xf, ","); i > 0 {
			return strings.TrimSpace(xf[:i])
		}
		return xf
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func (s *Server) securityMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		w.Header().Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")

		// Same-origin CSRF check on mutating API calls when Origin header is present.
		switch r.Method {
		case http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete:
			if origin := strings.TrimSpace(r.Header.Get("Origin")); origin != "" {
				u, err := url.Parse(origin)
				if err != nil || !strings.EqualFold(u.Host, r.Host) {
					writeError(w, http.StatusForbidden, "cross-origin request blocked")
					return
				}
			}
		}

		next.ServeHTTP(w, r)
	})
}

func (s *Server) currentUser(r *http.Request) (model.User, bool) {
	raw := auth.ReadSessionToken(r)
	if raw == "" {
		return model.User{}, false
	}
	return s.store.GetSessionUser(auth.HashToken(raw))
}

func (s *Server) requireAuth(w http.ResponseWriter, r *http.Request) (model.User, bool) {
	u, ok := s.currentUser(r)
	if !ok {
		writeError(w, http.StatusUnauthorized, "please sign in to continue")
		return model.User{}, false
	}
	return u, true
}

func (s *Server) requireSuperAdmin(w http.ResponseWriter, r *http.Request) (model.User, bool) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return model.User{}, false
	}
	if !u.IsSuperAdmin() {
		writeError(w, http.StatusForbidden, "super admin access required")
		return model.User{}, false
	}
	return u, true
}

func (s *Server) requireModerator(w http.ResponseWriter, r *http.Request) (model.User, bool) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return model.User{}, false
	}
	if !u.IsModerator() {
		writeError(w, http.StatusForbidden, "moderator access required")
		return model.User{}, false
	}
	return u, true
}

func (s *Server) issueSession(w http.ResponseWriter, r *http.Request, userID string) error {
	raw, hash, err := auth.NewSessionToken()
	if err != nil {
		return err
	}
	expiresAt := time.Now().UTC().Add(auth.SessionTTL)
	if err := s.store.CreateSession(userID, hash, r.UserAgent(), expiresAt); err != nil {
		return err
	}
	auth.SetSessionCookie(w, r, raw, expiresAt)
	return nil
}

func (s *Server) handleRegister(w http.ResponseWriter, r *http.Request) {
	if !s.store.GetSettings().Site.RegistrationOpen {
		writeError(w, http.StatusForbidden, "new account registration is currently paused")
		return
	}
	if !s.authLimiter.allow("reg:" + clientIP(r)) {
		writeError(w, http.StatusTooManyRequests, "too many signup attempts — please try again shortly")
		return
	}
	var req struct {
		DisplayName      string `json:"displayName"`
		Email            string `json:"email"`
		Password         string `json:"password"`
		PreferredLang    string `json:"preferredLang"`
		ConfirmAge18     bool   `json:"confirmAge18"`
		AcceptTerms      bool   `json:"acceptTerms"`
		ConsentAnalytics bool   `json:"consentAnalytics"`
		ConsentAds       bool   `json:"consentPersonalizedAds"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid registration body")
		return
	}
	req.DisplayName = strings.TrimSpace(req.DisplayName)
	if len(req.DisplayName) < 2 || len(req.DisplayName) > 80 {
		writeError(w, http.StatusBadRequest, "display name must be between 2 and 80 characters")
		return
	}
	if err := auth.ValidateEmail(req.Email); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := auth.ValidatePassword(req.Password); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if !req.ConfirmAge18 {
		writeError(w, http.StatusBadRequest, "you must confirm you are 18 or older to create an account")
		return
	}
	if !req.AcceptTerms {
		writeError(w, http.StatusBadRequest, "please accept the Terms of Use and Privacy Policy")
		return
	}

	hash, err := auth.HashPassword(req.Password)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not secure password")
		return
	}

	user, err := s.store.CreateUser(
		req.DisplayName,
		auth.NormaliseEmail(req.Email),
		hash,
		req.PreferredLang,
		req.ConsentAnalytics,
		req.ConsentAds,
		nil, // roles are only ever granted by `phodni promote` or an existing super admin
	)
	if err != nil {
		if errors.Is(err, store.ErrEmailExists) {
			writeError(w, http.StatusConflict, err.Error())
			return
		}
		writeError(w, http.StatusInternalServerError, "could not create account")
		return
	}

	if err := s.issueSession(w, r, user.ID); err != nil {
		writeError(w, http.StatusInternalServerError, "account created, but session failed")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"user": user})
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	if !s.authLimiter.allow("login:" + clientIP(r)) {
		writeError(w, http.StatusTooManyRequests, "too many login attempts — please try again shortly")
		return
	}
	var req struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid login body")
		return
	}
	user, hash, err := s.store.GetUserAuthByEmail(auth.NormaliseEmail(req.Email))
	if err != nil || !auth.VerifyPassword(req.Password, hash) {
		writeError(w, http.StatusUnauthorized, "invalid email or password")
		return
	}
	if err := s.issueSession(w, r, user.ID); err != nil {
		writeError(w, http.StatusInternalServerError, "could not start session")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": user})
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	if raw := auth.ReadSessionToken(r); raw != "" {
		_ = s.store.DeleteSession(auth.HashToken(raw))
	}
	auth.ClearSessionCookie(w, r)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	u, ok := s.currentUser(r)
	if !ok {
		writeJSON(w, http.StatusOK, map[string]any{"user": nil})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": u})
}

func (s *Server) handleUpdateMe(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	var req struct {
		DisplayName      string `json:"displayName"`
		PreferredLang    string `json:"preferredLang"`
		DietPref         string `json:"dietPref"`
		ConsentAnalytics *bool  `json:"consentAnalytics"`
		ConsentAds       *bool  `json:"consentPersonalizedAds"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid profile update body")
		return
	}
	updated, err := s.store.UpdateUser(u.ID, req.DisplayName, req.PreferredLang, req.DietPref, req.ConsentAnalytics, req.ConsentAds)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not update profile")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": updated})
}

func (s *Server) handleExportMe(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	subs := []model.Submission{}
	for _, sub := range s.store.ListSubmissions() {
		if sub.AuthorID == u.ID {
			subs = append(subs, sub)
		}
	}
	edits := []model.EditSuggestion{}
	for _, ed := range s.store.ListEditSuggestions() {
		if ed.ProposerID == u.ID {
			edits = append(edits, ed)
		}
	}
	w.Header().Set("Content-Disposition", `attachment; filename="phodni-my-data.json"`)
	writeJSON(w, http.StatusOK, map[string]any{
		"exportedAt":  time.Now().UTC(),
		"profile":     u,
		"submissions": subs,
		"edits":       edits,
	})
}

func (s *Server) handleDeleteMe(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	var req struct {
		KeepRecipes bool `json:"keepRecipes"`
	}
	// Body is optional; default keepRecipes=true matches spec ("Former member").
	req.KeepRecipes = true
	_ = decodeJSON(r, &req)

	if err := s.store.DeleteUserAccount(u.ID, req.KeepRecipes); err != nil {
		writeError(w, http.StatusInternalServerError, "could not delete account")
		return
	}
	auth.ClearSessionCookie(w, r)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

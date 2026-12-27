package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io/fs"
	"log"
	"math"
	"net/http"
	"os"
	"path"
	"strconv"
	"strings"
	"time"

	"github.com/dhawalhost/phodnidiaries/internal/connectors"
	"github.com/dhawalhost/phodnidiaries/internal/importer"
	"github.com/dhawalhost/phodnidiaries/internal/model"
	"github.com/dhawalhost/phodnidiaries/internal/nutrition"
	"github.com/dhawalhost/phodnidiaries/internal/search"
	"github.com/dhawalhost/phodnidiaries/internal/store"
)

// Server wires HTTP API endpoints, SSR SEO injection, and embedded SPA assets.
type Server struct {
	store            store.Repository
	pipeline         *importer.Pipeline
	connectors       *connectors.Manager
	distFS           fs.FS
	mux              *http.ServeMux
	handler          http.Handler
	authLimiter      *rateLimiter
	dailyImportLimit int
}

func parseEmailAllowlist(values ...string) []string {
	seen := make(map[string]bool)
	out := []string{}
	for _, raw := range values {
		for _, part := range strings.Split(raw, ",") {
			e := strings.ToLower(strings.TrimSpace(part))
			if e != "" && !seen[e] {
				seen[e] = true
				out = append(out, e)
			}
		}
	}
	return out
}

// New creates a new HTTP server handler.
func New(s store.Repository, p *importer.Pipeline, distFS fs.FS) *Server {
	cliEnabled, _ := p.LocalCLIStatus()
	limit := 20
	if raw := strings.TrimSpace(os.Getenv("DAILY_IMPORT_LIMIT")); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n > 0 {
			limit = n
		}
	}
	srv := &Server{
		store:            s,
		pipeline:         p,
		connectors:       connectors.New(cliEnabled),
		distFS:           distFS,
		mux:              http.NewServeMux(),
		authLimiter:      newRateLimiter(20, 15*time.Minute),
		dailyImportLimit: limit,
	}
	// Signup never grants roles: without email verification, anyone could register
	// with an allowlisted address first and take over the admin portal.
	if len(parseEmailAllowlist(os.Getenv("SUPER_ADMIN_EMAILS"), os.Getenv("ADMIN_EMAIL"))) > 0 {
		log.Printf("SUPER_ADMIN_EMAILS / ADMIN_EMAIL are ignored at signup. Grant admin with: make promote EMAIL=<email>")
	}
	srv.routes()
	srv.handler = srv.securityMiddleware(srv.mux)
	return srv
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	s.handler.ServeHTTP(w, r)
}

func (s *Server) routes() {
	s.mux.HandleFunc("GET /api/health", s.handleHealth)
	s.mux.HandleFunc("GET /api/bootstrap", s.handleBootstrap)
	s.mux.HandleFunc("GET /api/recipes", s.handleListRecipes)
	s.mux.HandleFunc("GET /api/recipes/{slug}", s.handleGetRecipe)
	s.mux.HandleFunc("GET /api/search", s.handleSearch)
	s.mux.HandleFunc("GET /api/suggestions", s.handleSuggestions)

	// Authentication & DPDP Act 2023 self-serve account controls
	s.mux.HandleFunc("POST /api/auth/register", s.handleRegister)
	s.mux.HandleFunc("POST /api/auth/login", s.handleLogin)
	s.mux.HandleFunc("POST /api/auth/logout", s.handleLogout)
	s.mux.HandleFunc("GET /api/auth/me", s.handleMe)
	s.mux.HandleFunc("PATCH /api/auth/me", s.handleUpdateMe)
	s.mux.HandleFunc("GET /api/auth/export", s.handleExportMe)
	s.mux.HandleFunc("DELETE /api/auth/me", s.handleDeleteMe)

	s.mux.HandleFunc("POST /api/imports", s.handleStartImport)
	s.mux.HandleFunc("GET /api/imports/{id}", s.handleGetImport)

	s.mux.HandleFunc("GET /api/submissions", s.handleListSubmissions)
	s.mux.HandleFunc("POST /api/submissions", s.handleCreateSubmission)

	s.mux.HandleFunc("POST /api/recipes/{slug}/rate", s.handleRateRecipe)

	s.mux.HandleFunc("GET /api/edits", s.handleListEdits)
	s.mux.HandleFunc("POST /api/recipes/{slug}/edits", s.handleCreateEdit)
	s.mux.HandleFunc("POST /api/edits/{id}/resolve", s.handleResolveEdit)
	s.mux.HandleFunc("POST /api/edits/{id}/expire", s.handleExpireEdit)

	s.mux.HandleFunc("GET /api/reports", s.handleListReports)
	s.mux.HandleFunc("POST /api/recipes/{slug}/report", s.handleCreateReport)
	s.mux.HandleFunc("POST /api/reports/{id}/resolve", s.handleResolveReport)

	s.mux.HandleFunc("GET /api/moderation/queue", s.handleModerationQueue)
	s.mux.HandleFunc("POST /api/moderation/submissions/{id}", s.handleModerateSubmission)

	s.mux.HandleFunc("GET /api/connectors", s.handleListConnectors)
	s.mux.HandleFunc("POST /api/connectors/{id}/connect", s.handleConnectConnector)
	s.mux.HandleFunc("POST /api/connectors/{id}/code", s.handleSubmitConnectorCode)
	s.mux.HandleFunc("POST /api/connectors/{id}/disconnect", s.handleDisconnectConnector)
	s.mux.HandleFunc("POST /api/connectors/{id}/test", s.handleTestConnector)

	// Public policies & ads.txt
	s.mux.HandleFunc("GET /ads.txt", s.handleAdsTxt)
	s.mux.HandleFunc("GET /api/policies/{kind}", s.handleGetPolicy)

	// Super Admin Portal (all require moderator role)
	s.mux.HandleFunc("GET /api/admin/overview", s.handleAdminOverview)
	s.mux.HandleFunc("GET /api/admin/users", s.handleAdminListUsers)
	s.mux.HandleFunc("PATCH /api/admin/users/{id}/role", s.handleAdminUpdateUserRole)
	s.mux.HandleFunc("POST /api/admin/users/{id}/revoke-sessions", s.handleAdminRevokeUserSessions)
	s.mux.HandleFunc("DELETE /api/admin/users/{id}", s.handleAdminDeleteUser)
	s.mux.HandleFunc("GET /api/admin/recipes", s.handleAdminListRecipes)
	s.mux.HandleFunc("PATCH /api/admin/recipes/{slug}", s.handleAdminUpdateRecipe)
	s.mux.HandleFunc("DELETE /api/admin/recipes/{slug}", s.handleAdminDeleteRecipe)
	s.mux.HandleFunc("GET /api/admin/settings", s.handleAdminGetSettings)
	s.mux.HandleFunc("PUT /api/admin/settings", s.handleAdminSaveSettings)
	s.mux.HandleFunc("GET /api/admin/imports", s.handleAdminListImports)
	s.mux.HandleFunc("GET /api/admin/ads", s.handleAdminGetAds)
	s.mux.HandleFunc("PUT /api/admin/ads/slots/{id}", s.handleAdminUpsertAdSlot)
	s.mux.HandleFunc("POST /api/admin/ads/sponsors", s.handleAdminCreateSponsor)
	s.mux.HandleFunc("PUT /api/admin/ads/sponsors/{id}", s.handleAdminUpdateSponsor)
	s.mux.HandleFunc("DELETE /api/admin/ads/sponsors/{id}", s.handleAdminDeleteSponsor)
	s.mux.HandleFunc("GET /api/admin/policies", s.handleAdminListPolicies)
	s.mux.HandleFunc("PUT /api/admin/policies/{kind}", s.handleAdminSavePolicy)
	s.mux.HandleFunc("GET /api/admin/audit", s.handleAdminListAudit)

	s.mux.HandleFunc("/", s.handleSPA)
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func decodeJSON(r *http.Request, dst any) error {
	defer r.Body.Close()
	dec := json.NewDecoder(r.Body)
	return dec.Decode(dst)
}

func parseLang(v string) model.Lang {
	if v == "hi" {
		return model.LangHI
	}
	return model.LangEN
}

func (s *Server) handleHealth(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"status": "ok"})
}

func (s *Server) handleListConnectors(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireSuperAdmin(w, r); !ok {
		return
	}
	list := s.connectors.List(r.Context())
	if list == nil {
		list = []connectors.ConnectorInfo{}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"enabled":    s.connectors.Enabled(),
		"connectors": list,
	})
}

func (s *Server) handleConnectConnector(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireSuperAdmin(w, r); !ok {
		return
	}
	id := r.PathValue("id")
	session, err := s.connectors.StartLogin(id)
	if err != nil {
		if errors.Is(err, connectors.ErrDisabled) {
			writeError(w, http.StatusForbidden, err.Error())
			return
		}
		if errors.Is(err, connectors.ErrUnknown) {
			writeError(w, http.StatusNotFound, err.Error())
			return
		}
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, session)
}

func (s *Server) handleSubmitConnectorCode(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireSuperAdmin(w, r); !ok {
		return
	}
	id := r.PathValue("id")
	var req struct {
		Code string `json:"code"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid code payload")
		return
	}
	if strings.TrimSpace(req.Code) == "" {
		writeError(w, http.StatusBadRequest, "authentication code is required")
		return
	}
	info, msg, sessionActive, err := s.connectors.SubmitCode(r.Context(), id, req.Code)
	if err != nil {
		if errors.Is(err, connectors.ErrDisabled) {
			writeError(w, http.StatusForbidden, err.Error())
			return
		}
		if errors.Is(err, connectors.ErrUnknown) {
			writeError(w, http.StatusNotFound, err.Error())
			return
		}
		if errors.Is(err, connectors.ErrNoActiveLogin) {
			writeError(w, http.StatusConflict, err.Error())
			return
		}
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":            info.Authenticated,
		"connector":     info,
		"message":       msg,
		"sessionActive": sessionActive,
	})
}

func (s *Server) handleDisconnectConnector(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireSuperAdmin(w, r); !ok {
		return
	}
	id := r.PathValue("id")
	if err := s.connectors.Disconnect(r.Context(), id); err != nil {
		if errors.Is(err, connectors.ErrDisabled) {
			writeError(w, http.StatusForbidden, err.Error())
			return
		}
		if errors.Is(err, connectors.ErrUnknown) {
			writeError(w, http.StatusNotFound, err.Error())
			return
		}
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	info, _ := s.connectors.Test(r.Context(), id)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "connector": info})
}

func (s *Server) handleTestConnector(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireSuperAdmin(w, r); !ok {
		return
	}
	id := r.PathValue("id")
	info, err := s.connectors.Test(r.Context(), id)
	if err != nil {
		if errors.Is(err, connectors.ErrUnknown) {
			writeError(w, http.StatusNotFound, err.Error())
			return
		}
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"connector":    info,
		"pendingLogin": s.connectors.HasActiveLogin(id),
	})
}

func (s *Server) handleBootstrap(w http.ResponseWriter, _ *http.Request) {
	ok, provider := s.pipeline.LLMConfigured()
	cliEnabled, clis := s.pipeline.LocalCLIStatus()
	cfg := s.store.GetSettings()
	effectiveCLI := cliEnabled && cfg.AI.EnableLocalCLI
	limit := cfg.AI.DailyImportLimit
	if limit <= 0 {
		limit = s.dailyImportLimit
	}
	writeJSON(w, http.StatusOK, model.BootstrapPayload{
		Recipes:          s.store.ListPublishedRecipes(false),
		Ingredients:      s.store.Ingredients(),
		Glossary:         s.store.Glossary(),
		MLPer:            nutrition.MLPer,
		DailyRef:         nutrition.DailyRef,
		HighProteinG:     nutrition.HighProteinG,
		LLMConfigured:    ok,
		LLMProvider:      provider,
		LocalCLIEnabled:  effectiveCLI,
		AvailableCLIs:    clis,
		Ads:              s.buildPublicAdsConfig(cfg),
		Announcement:     model.T{EN: cfg.Site.AnnouncementEN, HI: cfg.Site.AnnouncementHI},
		GrievanceEmail:   cfg.Site.GrievanceEmail,
		RegistrationOpen: cfg.Site.RegistrationOpen,
		AllowBYOK:        cfg.AI.AllowBYOK,
		MaintenanceMode:  cfg.AI.MaintenanceMode,
		DailyImportLimit: limit,
	})
}

func (s *Server) handleListRecipes(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, s.store.ListPublishedRecipes(false))
}

func (s *Server) handleGetRecipe(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	rec, ok := s.store.GetRecipe(slug, false)
	if !ok {
		writeError(w, http.StatusNotFound, "recipe not found")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"recipe":  rec,
		"ratings": s.store.ListRatings(slug),
	})
}

func (s *Server) handleSearch(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	recipes := s.store.ListPublishedRecipes(false)
	ingMap := s.store.IngredientMap()

	var chips []string
	if raw := strings.TrimSpace(q.Get("f")); raw != "" {
		for _, c := range strings.Split(raw, ",") {
			if c = strings.TrimSpace(c); c != "" {
				chips = append(chips, c)
			}
		}
	}
	maxMin, _ := strconv.Atoi(q.Get("maxMin"))
	difficulty, _ := strconv.Atoi(q.Get("difficulty"))
	maxKcal, _ := strconv.ParseFloat(q.Get("maxKcal"), 64)
	minProtein, _ := strconv.ParseFloat(q.Get("minProtein"), 64)

	filtered := search.FilterRecipes(recipes, search.FilterParams{
		Chips:      chips,
		MaxMin:     maxMin,
		Difficulty: difficulty,
		Region:     q.Get("region"),
		MaxKcal:    maxKcal,
		MinProtein: minProtein,
	})

	if q.Get("mode") == "kitchen" {
		var have []string
		if raw := strings.TrimSpace(q.Get("have")); raw != "" {
			for _, h := range strings.Split(raw, ",") {
				if h = strings.TrimSpace(h); h != "" {
					have = append(have, h)
				}
			}
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"matches": search.KitchenMatches(filtered, ingMap, have),
		})
		return
	}

	results := search.SearchRecipes(filtered, ingMap, q.Get("q"))
	writeJSON(w, http.StatusOK, map[string]any{
		"results": results,
	})
}

func (s *Server) handleSuggestions(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query().Get("q")
	lang := parseLang(r.URL.Query().Get("lang"))
	items := search.Suggestions(s.store.ListPublishedRecipes(false), s.store.IngredientMap(), q, lang)
	writeJSON(w, http.StatusOK, map[string]any{"suggestions": items})
}

func (s *Server) handleStartImport(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	cfg := s.store.GetSettings()
	if cfg.AI.MaintenanceMode && !u.IsSuperAdmin() {
		writeError(w, http.StatusServiceUnavailable, "AI recipe imports are temporarily paused for maintenance")
		return
	}
	limit := cfg.AI.DailyImportLimit
	if limit <= 0 {
		limit = s.dailyImportLimit
	}
	if !u.IsModerator() && s.store.CountUserImportsToday(u.ID) >= limit {
		writeError(w, http.StatusTooManyRequests, fmt.Sprintf("daily AI import limit reached (%d/day) — try again tomorrow", limit))
		return
	}
	var req importer.Request
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	req.UserID = u.ID
	req.AuthorName = u.DisplayName
	req.RuntimeAI = &cfg.AI
	if mode := strings.TrimSpace(r.Header.Get("X-LLM-Mode")); mode != "" {
		if mode == "byok" && !cfg.AI.AllowBYOK && !u.IsSuperAdmin() {
			writeError(w, http.StatusForbidden, "custom API keys (BYOK) are currently disabled by an administrator")
			return
		}
		if mode == "cli" && (!u.IsSuperAdmin() || !cfg.AI.EnableLocalCLI) {
			writeError(w, http.StatusForbidden, "local CLI connectors require super admin access and must be enabled")
			return
		}
		req.LLM = &importer.LLMOverride{
			Mode:     mode,
			Provider: strings.TrimSpace(r.Header.Get("X-LLM-Provider")),
			APIKey:   strings.TrimSpace(r.Header.Get("X-LLM-API-Key")),
			Model:    strings.TrimSpace(r.Header.Get("X-LLM-Model")),
			BaseURL:  strings.TrimSpace(r.Header.Get("X-LLM-Base-URL")),
			CLI:      strings.TrimSpace(r.Header.Get("X-LLM-CLI")),
		}
	}
	job := s.pipeline.Start(req)
	writeJSON(w, http.StatusAccepted, job)
}

func (s *Server) handleGetImport(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	id := r.PathValue("id")
	job, found := s.store.GetImportJob(id)
	if !found {
		writeError(w, http.StatusNotFound, "import job not found")
		return
	}
	if job.UserID != "" && job.UserID != u.ID && !u.IsModerator() {
		writeError(w, http.StatusForbidden, "you do not have access to this import job")
		return
	}
	writeJSON(w, http.StatusOK, job)
}

func (s *Server) handleListSubmissions(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	all := s.store.ListSubmissions()
	if u.IsModerator() {
		writeJSON(w, http.StatusOK, all)
		return
	}
	own := []model.Submission{}
	for _, sub := range all {
		if sub.AuthorID == u.ID {
			own = append(own, sub)
		}
	}
	writeJSON(w, http.StatusOK, own)
}

func (s *Server) handleCreateSubmission(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	var req struct {
		Recipe         model.Recipe           `json:"recipe"`
		SafetyWarnings []model.SafetyWarning  `json:"safetyWarnings"`
		Duplicates     []model.DuplicateMatch `json:"duplicates"`
		Flags          []model.ImportFlag     `json:"flags"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid submission body")
		return
	}
	if strings.TrimSpace(req.Recipe.Title.EN) == "" {
		writeError(w, http.StatusBadRequest, "recipe title is required")
		return
	}
	req.Recipe.Author = u.DisplayName
	serverWarnings, serverDups := s.pipeline.ReviewChecks(req.Recipe)
	warnings := mergeWarnings(req.SafetyWarnings, serverWarnings)
	dups := mergeDuplicates(req.Duplicates, serverDups)
	threshold := s.store.GetSettings().Site.AutoPublishThreshold
	autoPublish := s.canAutoPublish(u, threshold) && len(warnings) == 0 && len(dups) == 0

	sub := s.store.CreateSubmission(model.Submission{
		Recipe:         req.Recipe,
		AuthorID:       u.ID,
		AuthorName:     u.DisplayName,
		Status:         "in_review",
		SafetyWarnings: warnings,
		Duplicates:     dups,
		Flags:          req.Flags,
	})
	if autoPublish {
		note := "Published automatically: trusted contributor, safety and duplicate checks passed."
		if published, err := s.store.ModerateSubmission(sub.ID, "publish", note, "Auto-publish"); err == nil {
			sub = published
			s.store.RecordAuditLog(u.ID, u.DisplayName, "submission.auto_published", published.Recipe.Slug, note)
			s.maybePromoteContributor(u.ID)
		}
	}
	writeJSON(w, http.StatusCreated, sub)
}

func (s *Server) handleRateRecipe(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	slug := r.PathValue("slug")
	var req struct {
		Stars int    `json:"stars"`
		Note  string `json:"note"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid rating body")
		return
	}
	updated, err := s.store.AddRating(slug, u.ID, u.DisplayName, req.Stars, req.Note)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "recipe not found")
			return
		}
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"recipe":  updated,
		"ratings": s.store.ListRatings(slug),
	})
}

func (s *Server) handleListEdits(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	all := s.store.ListEditSuggestions()
	if u.IsModerator() {
		writeJSON(w, http.StatusOK, all)
		return
	}
	visible := []model.EditSuggestion{}
	for _, ed := range all {
		if ed.ProposerID == u.ID || strings.EqualFold(ed.OwnerName, u.DisplayName) {
			visible = append(visible, ed)
		}
	}
	writeJSON(w, http.StatusOK, visible)
}

func (s *Server) handleCreateEdit(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	slug := r.PathValue("slug")
	var req struct {
		Reason string             `json:"reason"`
		After  model.EditSnapshot `json:"after"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid edit suggestion body")
		return
	}
	if strings.TrimSpace(req.Reason) == "" {
		writeError(w, http.StatusBadRequest, "reason is required")
		return
	}
	edit, err := s.store.CreateEditSuggestion(slug, u.ID, u.DisplayName, req.Reason, req.After)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "recipe not found")
			return
		}
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, edit)
}

func (s *Server) handleResolveEdit(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	id := r.PathValue("id")
	var target *model.EditSuggestion
	for _, ed := range s.store.ListEditSuggestions() {
		if ed.ID == id {
			c := ed
			target = &c
			break
		}
	}
	if target == nil {
		writeError(w, http.StatusNotFound, "edit suggestion not found")
		return
	}
	if !u.IsModerator() && !strings.EqualFold(target.OwnerName, u.DisplayName) {
		writeError(w, http.StatusForbidden, "only the recipe owner or a moderator can decide on this edit")
		return
	}
	var req struct {
		Action string `json:"action"` // approve | reject
		Note   string `json:"note"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid resolve body")
		return
	}
	edit, err := s.store.ResolveEditSuggestion(id, req.Action, u.DisplayName, req.Note)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "edit suggestion not found")
			return
		}
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, edit)
}

func (s *Server) handleExpireEdit(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireModerator(w, r); !ok {
		return
	}
	id := r.PathValue("id")
	edit, err := s.store.SimulateExpireEdit(id)
	if err != nil {
		writeError(w, http.StatusNotFound, "edit suggestion not found")
		return
	}
	writeJSON(w, http.StatusOK, edit)
}

func (s *Server) handleListReports(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireModerator(w, r); !ok {
		return
	}
	writeJSON(w, http.StatusOK, s.store.ListReports())
}

func (s *Server) handleCreateReport(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	slug := r.PathValue("slug")
	var req struct {
		Reason  string `json:"reason"`
		Details string `json:"details"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid report body")
		return
	}
	if req.Reason == "" {
		writeError(w, http.StatusBadRequest, "reason is required")
		return
	}
	rep, autoHidden, err := s.store.CreateReport(slug, u.ID, u.DisplayName, req.Reason, req.Details)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "recipe not found")
			return
		}
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"report":     rep,
		"autoHidden": autoHidden,
	})
}

func (s *Server) handleResolveReport(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireModerator(w, r); !ok {
		return
	}
	id := r.PathValue("id")
	var req struct {
		Action string `json:"action"` // dismiss | hide
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid report resolve body")
		return
	}
	rep, err := s.store.ResolveReport(id, req.Action)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "report not found")
			return
		}
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, rep)
}

func (s *Server) handleModerationQueue(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireModerator(w, r); !ok {
		return
	}
	pendingSubs := []model.Submission{}
	for _, sub := range s.store.ListSubmissions() {
		if sub.Status == "in_review" {
			pendingSubs = append(pendingSubs, sub)
		}
	}
	escalatedEdits := []model.EditSuggestion{}
	for _, e := range s.store.ListEditSuggestions() {
		if e.Status == "escalated" || e.Status == "pending" {
			escalatedEdits = append(escalatedEdits, e)
		}
	}
	openReports := []model.Report{}
	for _, rep := range s.store.ListReports() {
		if rep.Status == "open" {
			openReports = append(openReports, rep)
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"submissions": pendingSubs,
		"edits":       escalatedEdits,
		"reports":     openReports,
		"allRecipes":  s.store.ListPublishedRecipes(true),
	})
}

func (s *Server) handleModerateSubmission(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireModerator(w, r)
	if !ok {
		return
	}
	id := r.PathValue("id")
	var req struct {
		Action string `json:"action"` // publish | needs_changes | reject
		Note   string `json:"note"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid moderation body")
		return
	}
	sub, err := s.store.ModerateSubmission(id, req.Action, req.Note, u.DisplayName)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "submission not found")
			return
		}
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if sub.Status == "published" {
		s.maybePromoteContributor(sub.AuthorID)
	}
	writeJSON(w, http.StatusOK, sub)
}

func (s *Server) handleSPA(w http.ResponseWriter, r *http.Request) {
	cleanPath := path.Clean("/" + r.URL.Path)

	// Redirect bare root to /en
	if cleanPath == "/" {
		http.Redirect(w, r, "/en", http.StatusTemporaryRedirect)
		return
	}

	// Serve static assets directly if they exist in distFS.
	rel := strings.TrimPrefix(cleanPath, "/")
	if rel != "" && !strings.HasSuffix(cleanPath, "/") {
		if info, err := fs.Stat(s.distFS, rel); err == nil && !info.IsDir() {
			if strings.HasPrefix(rel, "assets/") {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			} else {
				w.Header().Set("Cache-Control", "no-cache")
			}
			http.FileServer(http.FS(s.distFS)).ServeHTTP(w, r)
			return
		}
	}

	rawHTML, err := fs.ReadFile(s.distFS, "index.html")
	if err != nil {
		http.Error(w, "frontend not built: run `make build` (or `cd web && npm run build`) and rebuild the server", http.StatusInternalServerError)
		return
	}
	page := string(rawHTML)

	lang := model.LangEN
	parts := strings.Split(strings.Trim(cleanPath, "/"), "/")
	if len(parts) > 0 && parts[0] == "hi" {
		lang = model.LangHI
	}
	page = strings.Replace(page, `<html lang="en">`, fmt.Sprintf(`<html lang="%s">`, lang), 1)

	title := "Phodni Diaries"
	desc := "Cook it right the first time — Indian home cooking with nutrition per person, scaling, and cook mode."
	if lang == model.LangHI {
		title = "फोडणी डायरीज़"
		desc = "पहली बार में ही सही बनाएँ — प्रति व्यक्ति पोषण और कुक मोड के साथ भारतीय घरेलू रेसिपी।"
	}
	var headInject strings.Builder

	// SSR SEO & schema.org Recipe JSON-LD injection for /{lang}/recipe/{slug}[/cook]
	if len(parts) >= 3 && (parts[0] == "en" || parts[0] == "hi") && parts[1] == "recipe" {
		slug := parts[2]
		rec, ok := s.store.GetRecipe(slug, false)
		if !ok {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte(page))
			return
		}
		title = rec.Title.Get(lang) + " · " + title
		desc = rec.Description.Get(lang)

		ingMap := s.store.IngredientMap()
		var recipeIngs []string
		for _, g := range rec.Groups {
			for _, it := range g.Items {
				if ing, exists := ingMap[it.Ing]; exists {
					amt := nutrition.DisplayAmount(it, ing, 1, lang).Text
					recipeIngs = append(recipeIngs, amt+" "+ing.Name.Get(lang))
				} else {
					recipeIngs = append(recipeIngs, fmt.Sprintf("%g %s %s", it.Qty, it.Unit, it.RawName))
				}
			}
		}
		var stepsLD []map[string]string
		for _, st := range rec.Steps {
			stepsLD = append(stepsLD, map[string]string{
				"@type": "HowToStep",
				"text":  st.Text.Get(lang),
			})
		}
		per := rec.Nutrition.PerServing
		jsonLD := map[string]any{
			"@context":           "https://schema.org",
			"@type":              "Recipe",
			"name":               rec.Title.Get(lang),
			"description":        rec.Description.Get(lang),
			"author":             map[string]string{"@type": "Person", "name": rec.Author},
			"prepTime":           fmt.Sprintf("PT%dM", rec.PrepMin),
			"cookTime":           fmt.Sprintf("PT%dM", rec.CookMin),
			"totalTime":          fmt.Sprintf("PT%dM", rec.PrepMin+rec.CookMin),
			"recipeYield":        strconv.Itoa(rec.BaseServings),
			"recipeCuisine":      rec.Region.EN,
			"inLanguage":         string(lang),
			"recipeIngredient":   recipeIngs,
			"recipeInstructions": stepsLD,
			"nutrition": map[string]string{
				"@type":               "NutritionInformation",
				"calories":            fmt.Sprintf("%d calories", int(math.Round(per.Kcal))),
				"proteinContent":      fmt.Sprintf("%d g", int(math.Round(per.Protein))),
				"carbohydrateContent": fmt.Sprintf("%d g", int(math.Round(per.Carbs))),
				"fatContent":          fmt.Sprintf("%d g", int(math.Round(per.Fat))),
			},
		}
		if ldBytes, err := json.Marshal(jsonLD); err == nil {
			headInject.WriteString(`<script type="application/ld+json">` + string(ldBytes) + `</script>`)
		}
		headInject.WriteString(fmt.Sprintf(`<link rel="alternate" hreflang="en" href="/en/recipe/%s" />`, html.EscapeString(slug)))
		headInject.WriteString(fmt.Sprintf(`<link rel="alternate" hreflang="hi" href="/hi/recipe/%s" />`, html.EscapeString(slug)))
		if recBytes, err := json.Marshal(rec); err == nil {
			headInject.WriteString(`<script>window.__INITIAL_RECIPE__=` + string(recBytes) + `;</script>`)
		}
	} else {
		headInject.WriteString(`<link rel="alternate" hreflang="en" href="/en" /><link rel="alternate" hreflang="hi" href="/hi" />`)
	}

	page = strings.Replace(page, "<title>Phodni Diaries</title>", "<title>"+html.EscapeString(title)+"</title>", 1)
	page = strings.Replace(page, `content="Phodni Diaries description"`, `content="`+html.EscapeString(desc)+`"`, 1)
	page = strings.Replace(page, "</head>", headInject.String()+"</head>", 1)

	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(page))
}

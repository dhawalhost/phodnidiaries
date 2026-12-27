package server

import (
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/dhawalhost/phodnidiaries/internal/model"
	"github.com/dhawalhost/phodnidiaries/internal/store"
)

var validPlacements = map[string]bool{
	"feed":                     true,
	"recipe_after_ingredients": true,
	"recipe_before_community":  true,
}

var validAdProviders = map[string]bool{
	"none":    true,
	"direct":  true,
	"adsense": true,
	"gam":     true,
}

var validPolicyKinds = map[string]bool{
	"privacy":    true,
	"terms":      true,
	"guidelines": true,
}

var validDefaultProviders = map[string]bool{
	"auto":          true,
	"anthropic":     true,
	"gemini":        true,
	"deterministic": true,
}

func validHTTPURL(raw string) bool {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return false
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return false
	}
	return u.Host != ""
}

func normaliseAdsensePubID(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return ""
	}
	if strings.HasPrefix(s, "ca-pub-") {
		return strings.TrimPrefix(s, "ca-")
	}
	return s
}

func (s *Server) buildPublicAdsConfig(cfg model.AdminSettings) model.PublicAdsConfig {
	slots := s.store.ListAdSlots()
	if slots == nil {
		slots = []model.AdSlot{}
	}
	now := time.Now().UTC()
	activeSponsors := []model.Sponsor{}
	for _, sp := range s.store.ListSponsors() {
		if !sp.IsActive {
			continue
		}
		// A category blocked after the sponsor was added stops it from showing.
		if isBlockedCategory(sp.Category, cfg.Ads.BlockedCategories) {
			continue
		}
		if !sp.ActiveFrom.IsZero() && sp.ActiveFrom.After(now) {
			continue
		}
		if sp.ActiveUntil != nil && sp.ActiveUntil.Before(now) {
			continue
		}
		activeSponsors = append(activeSponsors, sp)
	}
	pub := ""
	if cfg.Ads.Enabled {
		pub = strings.TrimSpace(cfg.Ads.AdsensePublisherID)
	}
	return model.PublicAdsConfig{
		Enabled:            cfg.Ads.Enabled,
		AdsensePublisherID: pub,
		AmazonAffiliateTag: strings.TrimSpace(cfg.Ads.AmazonAffiliateTag),
		Slots:              slots,
		Sponsors:           activeSponsors,
		MaxFeedFrequency:   feedFrequency(cfg.Ads.MaxFeedFrequency),
	}
}

func feedFrequency(n int) int {
	if n < 4 || n > 20 {
		return 8
	}
	return n
}

// normaliseCategory turns "Kitchen Appliances" into "kitchen-appliances".
func normaliseCategory(c string) string {
	return strings.Join(strings.Fields(strings.ToLower(strings.ReplaceAll(c, "_", " "))), "-")
}

func isBlockedCategory(category string, blocked []string) bool {
	c := normaliseCategory(category)
	if c == "" {
		return false
	}
	for _, b := range blocked {
		if normaliseCategory(b) == c {
			return true
		}
	}
	return false
}

// checkSponsorCategory normalises the category and refuses blocked ones. New
// sponsors must have one; sponsors created before categories existed can still be
// paused or edited without one.
func (s *Server) checkSponsorCategory(w http.ResponseWriter, sp *model.Sponsor, required bool) bool {
	sp.Category = normaliseCategory(sp.Category)
	if sp.Category == "" && required {
		writeError(w, http.StatusBadRequest, "category is required (for example: spices, dairy, kitchen-appliances)")
		return false
	}
	if isBlockedCategory(sp.Category, s.store.GetSettings().Ads.BlockedCategories) {
		writeError(w, http.StatusBadRequest, fmt.Sprintf("category %q is blocked in Ads settings", sp.Category))
		return false
	}
	return true
}

func (s *Server) handleAdsTxt(w http.ResponseWriter, _ *http.Request) {
	ads := s.store.GetSettings().Ads
	pub := normaliseAdsensePubID(ads.AdsensePublisherID)
	extra := strings.TrimSpace(ads.AdsTxtExtra)
	if pub == "" && extra == "" {
		http.NotFound(w, &http.Request{})
		return
	}
	var b strings.Builder
	if pub != "" {
		b.WriteString(fmt.Sprintf("google.com, %s, DIRECT, f08c47fec0942fa0\n", pub))
	}
	if extra != "" {
		b.WriteString(extra)
		if !strings.HasSuffix(extra, "\n") {
			b.WriteByte('\n')
		}
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(b.String()))
}

func (s *Server) handleGetPolicy(w http.ResponseWriter, r *http.Request) {
	kind := r.PathValue("kind")
	if !validPolicyKinds[kind] {
		writeError(w, http.StatusNotFound, "policy not found")
		return
	}
	doc, ok := s.store.GetPolicyDocument(kind)
	if !ok {
		writeError(w, http.StatusNotFound, "policy not found")
		return
	}
	writeJSON(w, http.StatusOK, doc)
}

func (s *Server) handleAdminOverview(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireSuperAdmin(w, r); !ok {
		return
	}
	users := s.store.ListUsers()
	superAdminCount := 0
	modCount := 0
	for _, us := range users {
		if us.IsSuperAdmin() {
			superAdminCount++
		} else if us.ContributorLevel == "moderator" {
			modCount++
		}
	}
	recipes := s.store.ListPublishedRecipes(true)
	hiddenCount := 0
	for _, rec := range recipes {
		if rec.Hidden {
			hiddenCount++
		}
	}
	pendingSubs := 0
	for _, sub := range s.store.ListSubmissions() {
		if sub.Status == "in_review" {
			pendingSubs++
		}
	}
	pendingEdits := 0
	for _, ed := range s.store.ListEditSuggestions() {
		if ed.Status == "pending" || ed.Status == "escalated" {
			pendingEdits++
		}
	}
	openReports := 0
	for _, rep := range s.store.ListReports() {
		if rep.Status == "open" {
			openReports++
		}
	}
	cutoff := time.Now().UTC().Add(-24 * time.Hour)
	imports24h := 0
	totalCost := 0.0
	for _, j := range s.store.ListRecentImports(200) {
		totalCost += j.CostUSD
		if j.CreatedAt.After(cutoff) {
			imports24h++
		}
	}
	enabledSlots := 0
	for _, sl := range s.store.ListAdSlots() {
		if sl.Enabled && sl.Provider != "none" {
			enabledSlots++
		}
	}
	activeSponsors := 0
	for _, sp := range s.store.ListSponsors() {
		if sp.IsActive {
			activeSponsors++
		}
	}
	audit := s.store.ListAuditLogs(15)
	if audit == nil {
		audit = []model.AdminAuditLog{}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"usersTotal":         len(users),
		"superAdminsCount":   superAdminCount,
		"moderatorsCount":    modCount,
		"recipesPublished":   len(recipes) - hiddenCount,
		"recipesHidden":      hiddenCount,
		"pendingSubmissions": pendingSubs,
		"pendingEdits":       pendingEdits,
		"openReports":        openReports,
		"importsLast24h":     imports24h,
		"totalImportCostUsd": totalCost,
		"enabledAdSlots":     enabledSlots,
		"activeSponsors":     activeSponsors,
		"recentAudit":        audit,
	})
}

func (s *Server) handleAdminListUsers(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireSuperAdmin(w, r); !ok {
		return
	}
	users := s.store.ListUsers()
	if users == nil {
		users = []model.User{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"users": users})
}

func (s *Server) handleAdminUpdateUserRole(w http.ResponseWriter, r *http.Request) {
	actor, ok := s.requireSuperAdmin(w, r)
	if !ok {
		return
	}
	userID := r.PathValue("id")
	var req struct {
		ContributorLevel string `json:"contributorLevel"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid role payload")
		return
	}
	updated, err := s.store.UpdateUserRole(userID, strings.TrimSpace(req.ContributorLevel))
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "user not found")
			return
		}
		if errors.Is(err, store.ErrLastSuperAdmin) {
			writeError(w, http.StatusConflict, err.Error())
			return
		}
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	s.store.RecordAuditLog(actor.ID, actor.DisplayName, "user.role_updated", updated.Email, "role="+updated.ContributorLevel)
	writeJSON(w, http.StatusOK, map[string]any{"user": updated})
}

func (s *Server) handleAdminRevokeUserSessions(w http.ResponseWriter, r *http.Request) {
	actor, ok := s.requireSuperAdmin(w, r)
	if !ok {
		return
	}
	userID := r.PathValue("id")
	if err := s.store.RevokeUserSessions(userID); err != nil {
		writeError(w, http.StatusInternalServerError, "could not revoke sessions")
		return
	}
	s.store.RecordAuditLog(actor.ID, actor.DisplayName, "user.sessions_revoked", userID, "all active sessions signed out")
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) handleAdminDeleteUser(w http.ResponseWriter, r *http.Request) {
	actor, ok := s.requireSuperAdmin(w, r)
	if !ok {
		return
	}
	userID := r.PathValue("id")
	if userID == actor.ID {
		writeError(w, http.StatusConflict, "cannot delete your own active admin account from this panel — use Profile settings instead")
		return
	}
	users := s.store.ListUsers()
	var target *model.User
	superAdminCount := 0
	for i := range users {
		if users[i].IsSuperAdmin() {
			superAdminCount++
		}
		if users[i].ID == userID {
			target = &users[i]
		}
	}
	if target == nil {
		writeError(w, http.StatusNotFound, "user not found")
		return
	}
	if target.IsSuperAdmin() && superAdminCount <= 1 {
		writeError(w, http.StatusConflict, store.ErrLastSuperAdmin.Error())
		return
	}
	var req struct {
		KeepRecipes *bool `json:"keepRecipes"`
	}
	_ = decodeJSON(r, &req)
	keep := true
	if req.KeepRecipes != nil {
		keep = *req.KeepRecipes
	}
	if err := s.store.DeleteUserAccount(userID, keep); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "user not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "could not delete user account")
		return
	}
	s.store.RecordAuditLog(actor.ID, actor.DisplayName, "user.deleted", target.Email, fmt.Sprintf("keepRecipes=%t", keep))
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) handleAdminListRecipes(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireSuperAdmin(w, r); !ok {
		return
	}
	recipes := s.store.ListPublishedRecipes(true)
	if recipes == nil {
		recipes = []model.EnrichedRecipe{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"recipes": recipes})
}

func (s *Server) handleAdminUpdateRecipe(w http.ResponseWriter, r *http.Request) {
	actor, ok := s.requireSuperAdmin(w, r)
	if !ok {
		return
	}
	slug := r.PathValue("slug")
	var req struct {
		Hidden      *bool   `json:"hidden"`
		SponsoredBy *string `json:"sponsoredBy"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid recipe update payload")
		return
	}
	rec, err := s.store.AdminUpdateRecipe(slug, req.Hidden, req.SponsoredBy)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "recipe not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "could not update recipe")
		return
	}
	details := []string{}
	if req.Hidden != nil {
		details = append(details, fmt.Sprintf("hidden=%t", *req.Hidden))
	}
	if req.SponsoredBy != nil {
		details = append(details, fmt.Sprintf("sponsoredBy=%q", strings.TrimSpace(*req.SponsoredBy)))
	}
	s.store.RecordAuditLog(actor.ID, actor.DisplayName, "recipe.updated", slug, strings.Join(details, ", "))
	writeJSON(w, http.StatusOK, map[string]any{"recipe": rec})
}

func (s *Server) handleAdminDeleteRecipe(w http.ResponseWriter, r *http.Request) {
	actor, ok := s.requireSuperAdmin(w, r)
	if !ok {
		return
	}
	slug := r.PathValue("slug")
	if err := s.store.AdminDeleteRecipe(slug); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "recipe not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "could not delete recipe")
		return
	}
	s.store.RecordAuditLog(actor.ID, actor.DisplayName, "recipe.deleted", slug, "removed permanently")
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) handleAdminGetSettings(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireSuperAdmin(w, r); !ok {
		return
	}
	writeJSON(w, http.StatusOK, s.store.GetSettings())
}

func (s *Server) handleAdminSaveSettings(w http.ResponseWriter, r *http.Request) {
	actor, ok := s.requireSuperAdmin(w, r)
	if !ok {
		return
	}
	var cfg model.AdminSettings
	if err := decodeJSON(r, &cfg); err != nil {
		writeError(w, http.StatusBadRequest, "invalid settings payload")
		return
	}
	if cfg.AI.DailyImportLimit < 1 || cfg.AI.DailyImportLimit > 500 {
		writeError(w, http.StatusBadRequest, "dailyImportLimit must be between 1 and 500")
		return
	}
	cfg.AI.DefaultProvider = strings.ToLower(strings.TrimSpace(cfg.AI.DefaultProvider))
	if !validDefaultProviders[cfg.AI.DefaultProvider] {
		writeError(w, http.StatusBadRequest, "defaultProvider must be auto, anthropic, gemini, or deterministic")
		return
	}
	cfg.AI.AnthropicModel = strings.TrimSpace(cfg.AI.AnthropicModel)
	cfg.AI.GeminiModel = strings.TrimSpace(cfg.AI.GeminiModel)

	if cfg.Ads.MaxFeedFrequency < 4 || cfg.Ads.MaxFeedFrequency > 20 {
		writeError(w, http.StatusBadRequest, "maxFeedFrequency must be between 4 and 20")
		return
	}
	cfg.Ads.AdsensePublisherID = strings.TrimSpace(cfg.Ads.AdsensePublisherID)
	cfg.Ads.AmazonAffiliateTag = strings.TrimSpace(cfg.Ads.AmazonAffiliateTag)
	if cfg.Ads.BlockedCategories == nil {
		cfg.Ads.BlockedCategories = []string{}
	}
	if cfg.Site.AutoPublishThreshold < 0 || cfg.Site.AutoPublishThreshold > 50 {
		writeError(w, http.StatusBadRequest, "autoPublishThreshold must be between 0 and 50")
		return
	}
	cfg.Site.GrievanceEmail = strings.TrimSpace(cfg.Site.GrievanceEmail)
	cfg.Site.SupportEmail = strings.TrimSpace(cfg.Site.SupportEmail)

	saved, err := s.store.SaveSettings(cfg, actor.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not save settings")
		return
	}
	s.store.RecordAuditLog(actor.ID, actor.DisplayName, "settings.updated", "app_settings",
		fmt.Sprintf("ai.provider=%s, ai.limit=%d, ads.enabled=%t, site.regOpen=%t",
			saved.AI.DefaultProvider, saved.AI.DailyImportLimit, saved.Ads.Enabled, saved.Site.RegistrationOpen))
	writeJSON(w, http.StatusOK, saved)
}

func (s *Server) handleAdminListImports(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireSuperAdmin(w, r); !ok {
		return
	}
	list := s.store.ListRecentImports(50)
	if list == nil {
		list = []model.ImportJob{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"imports": list})
}

func (s *Server) handleAdminGetAds(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireSuperAdmin(w, r); !ok {
		return
	}
	slots := s.store.ListAdSlots()
	if slots == nil {
		slots = []model.AdSlot{}
	}
	sponsors := s.store.ListSponsors()
	if sponsors == nil {
		sponsors = []model.Sponsor{}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"config":   s.store.GetSettings().Ads,
		"slots":    slots,
		"sponsors": sponsors,
	})
}

func (s *Server) handleAdminUpsertAdSlot(w http.ResponseWriter, r *http.Request) {
	actor, ok := s.requireSuperAdmin(w, r)
	if !ok {
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	var req model.AdSlot
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid ad slot payload")
		return
	}
	req.ID = id
	if !validPlacements[req.Placement] {
		writeError(w, http.StatusBadRequest, "invalid placement")
		return
	}
	if !validAdProviders[req.Provider] {
		writeError(w, http.StatusBadRequest, "provider must be none, direct, adsense, or gam")
		return
	}
	saved, err := s.store.UpsertAdSlot(req)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not save ad slot")
		return
	}
	s.store.RecordAuditLog(actor.ID, actor.DisplayName, "ads.slot_updated", saved.ID,
		fmt.Sprintf("placement=%s, provider=%s, enabled=%t", saved.Placement, saved.Provider, saved.Enabled))
	writeJSON(w, http.StatusOK, map[string]any{"slot": saved})
}

func (s *Server) handleAdminCreateSponsor(w http.ResponseWriter, r *http.Request) {
	actor, ok := s.requireSuperAdmin(w, r)
	if !ok {
		return
	}
	var req model.Sponsor
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid sponsor payload")
		return
	}
	req.BrandName = strings.TrimSpace(req.BrandName)
	if req.BrandName == "" {
		writeError(w, http.StatusBadRequest, "brandName is required")
		return
	}
	if !validHTTPURL(req.TargetURL) {
		writeError(w, http.StatusBadRequest, "targetUrl must be a valid http or https URL")
		return
	}
	if req.Placement == "" {
		req.Placement = "feed"
	}
	if !validPlacements[req.Placement] {
		writeError(w, http.StatusBadRequest, "invalid placement")
		return
	}
	if !s.checkSponsorCategory(w, &req, true) {
		return
	}
	if req.CampaignLabel == "" {
		req.CampaignLabel = req.BrandName
	}
	created, err := s.store.CreateSponsor(req)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not create sponsor")
		return
	}
	s.store.RecordAuditLog(actor.ID, actor.DisplayName, "ads.sponsor_created", created.BrandName, "placement="+created.Placement)
	writeJSON(w, http.StatusCreated, map[string]any{"sponsor": created})
}

func (s *Server) handleAdminUpdateSponsor(w http.ResponseWriter, r *http.Request) {
	actor, ok := s.requireSuperAdmin(w, r)
	if !ok {
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	var req model.Sponsor
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid sponsor payload")
		return
	}
	req.ID = id
	req.BrandName = strings.TrimSpace(req.BrandName)
	if req.BrandName == "" {
		writeError(w, http.StatusBadRequest, "brandName is required")
		return
	}
	if !validHTTPURL(req.TargetURL) {
		writeError(w, http.StatusBadRequest, "targetUrl must be a valid http or https URL")
		return
	}
	if req.Placement == "" {
		req.Placement = "feed"
	}
	if !validPlacements[req.Placement] {
		writeError(w, http.StatusBadRequest, "invalid placement")
		return
	}
	if !s.checkSponsorCategory(w, &req, false) {
		return
	}
	updated, err := s.store.UpdateSponsor(req)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "sponsor not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "could not update sponsor")
		return
	}
	s.store.RecordAuditLog(actor.ID, actor.DisplayName, "ads.sponsor_updated", updated.BrandName, fmt.Sprintf("active=%t, placement=%s", updated.IsActive, updated.Placement))
	writeJSON(w, http.StatusOK, map[string]any{"sponsor": updated})
}

func (s *Server) handleAdminDeleteSponsor(w http.ResponseWriter, r *http.Request) {
	actor, ok := s.requireSuperAdmin(w, r)
	if !ok {
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	if err := s.store.DeleteSponsor(id); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "sponsor not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "could not delete sponsor")
		return
	}
	s.store.RecordAuditLog(actor.ID, actor.DisplayName, "ads.sponsor_deleted", id, "deleted")
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) handleAdminListPolicies(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireSuperAdmin(w, r); !ok {
		return
	}
	docs := s.store.ListPolicyDocuments()
	if docs == nil {
		docs = []model.PolicyDocument{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"policies": docs})
}

func (s *Server) handleAdminSavePolicy(w http.ResponseWriter, r *http.Request) {
	actor, ok := s.requireSuperAdmin(w, r)
	if !ok {
		return
	}
	kind := r.PathValue("kind")
	if !validPolicyKinds[kind] {
		writeError(w, http.StatusNotFound, "unknown policy kind")
		return
	}
	var doc model.PolicyDocument
	if err := decodeJSON(r, &doc); err != nil {
		writeError(w, http.StatusBadRequest, "invalid policy payload")
		return
	}
	doc.Kind = kind
	if strings.TrimSpace(doc.Title.EN) == "" && strings.TrimSpace(doc.Title.HI) == "" {
		writeError(w, http.StatusBadRequest, "policy title is required")
		return
	}
	saved, err := s.store.SavePolicyDocument(doc, actor.DisplayName)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not save policy document")
		return
	}
	s.store.RecordAuditLog(actor.ID, actor.DisplayName, "policy.updated", kind, fmt.Sprintf("version=%d", saved.Version))
	writeJSON(w, http.StatusOK, map[string]any{"policy": saved})
}

func (s *Server) handleAdminListAudit(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireSuperAdmin(w, r); !ok {
		return
	}
	logs := s.store.ListAuditLogs(100)
	if logs == nil {
		logs = []model.AdminAuditLog{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"logs": logs})
}

package store

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/dhawalhost/phodnidiaries/internal/model"
	"github.com/dhawalhost/phodnidiaries/internal/nutrition"
)

// ErrNotFound is returned when a requested entity does not exist.
var ErrNotFound = errors.New("not found")

// ErrEmailExists is returned when registering with an email already in use.
var ErrEmailExists = errors.New("an account with this email already exists")

func newID(prefix string) string {
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	return fmt.Sprintf("%s-%s", prefix, hex.EncodeToString(b))
}

func cloneRecipe(r model.Recipe) model.Recipe {
	raw, _ := json.Marshal(r)
	var out model.Recipe
	_ = json.Unmarshal(raw, &out)
	return out
}

func uniqueSlug(base string, exists func(string) bool) string {
	slug := strings.ToLower(strings.TrimSpace(base))
	var b strings.Builder
	lastDash := true
	for _, r := range slug {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
			lastDash = false
		} else if !lastDash {
			b.WriteRune('-')
			lastDash = true
		}
	}
	slug = strings.Trim(b.String(), "-")
	if slug == "" {
		slug = "community-recipe"
	}
	if !exists(slug) {
		return slug
	}
	for i := 2; i < 1000; i++ {
		cand := fmt.Sprintf("%s-%d", slug, i)
		if !exists(cand) {
			return cand
		}
	}
	return slug + "-" + newID("r")
}

// MemoryStore is a lightweight in-memory Repository implementation used exclusively by unit tests.
type MemoryStore struct {
	mu          sync.RWMutex
	ingredients []model.Ingredient
	ingMap      map[string]model.Ingredient
	glossary    []model.GlossaryTerm
	recipes     map[string]model.Recipe
	recipeOrder []string
	submissions map[string]model.Submission
	edits       map[string]model.EditSuggestion
	reports     map[string]model.Report
	ratings     []model.RatingEntry
	imports     map[string]model.ImportJob
	urlCache    map[string]string
	users       map[string]model.User
	creds       map[string]string // userID -> passwordHash
	sessions    map[string]memSession
	settings    model.AdminSettings
	adSlots     map[string]model.AdSlot
	sponsors    map[string]model.Sponsor
	policies    map[string]model.PolicyDocument
	auditLogs   []model.AdminAuditLog
	nextAuditID int64
}

type memSession struct {
	userID    string
	expiresAt time.Time
}

// NewMemory creates an in-memory Repository preloaded with the given test fixtures.
func NewMemory(ingredients []model.Ingredient, glossary []model.GlossaryTerm, recipes []model.Recipe) *MemoryStore {
	s := &MemoryStore{
		ingredients: append([]model.Ingredient(nil), ingredients...),
		ingMap:      make(map[string]model.Ingredient, len(ingredients)),
		glossary:    append([]model.GlossaryTerm(nil), glossary...),
		recipes:     make(map[string]model.Recipe, len(recipes)),
		submissions: make(map[string]model.Submission),
		edits:       make(map[string]model.EditSuggestion),
		reports:     make(map[string]model.Report),
		imports:     make(map[string]model.ImportJob),
		urlCache:    make(map[string]string),
		users:       make(map[string]model.User),
		creds:       make(map[string]string),
		sessions:    make(map[string]memSession),
		settings:    DefaultAdminSettings(),
		adSlots:     make(map[string]model.AdSlot),
		sponsors:    make(map[string]model.Sponsor),
		policies:    make(map[string]model.PolicyDocument),
		auditLogs:   []model.AdminAuditLog{},
		nextAuditID: 1,
	}
	for _, sl := range DefaultAdSlots() {
		s.adSlots[sl.ID] = sl
	}
	for _, pd := range DefaultPolicyDocuments() {
		s.policies[pd.Kind] = pd
	}
	for _, ing := range ingredients {
		s.ingMap[ing.ID] = ing
	}
	for _, r := range recipes {
		rc := cloneRecipe(r)
		if rc.Status == "" {
			rc.Status = "published"
		}
		if rc.Version == 0 {
			rc.Version = 1
		}
		s.recipes[rc.Slug] = rc
		s.recipeOrder = append(s.recipeOrder, rc.Slug)
	}
	return s
}

func (s *MemoryStore) Close() {}

func (s *MemoryStore) Ingredients() []model.Ingredient {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.Ingredient, len(s.ingredients))
	copy(out, s.ingredients)
	return out
}

func (s *MemoryStore) IngredientMap() map[string]model.Ingredient {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make(map[string]model.Ingredient, len(s.ingMap))
	for k, v := range s.ingMap {
		out[k] = v
	}
	return out
}

func (s *MemoryStore) Glossary() []model.GlossaryTerm {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.GlossaryTerm, len(s.glossary))
	copy(out, s.glossary)
	return out
}

func (s *MemoryStore) ListPublishedRecipes(includeHidden bool) []model.EnrichedRecipe {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.EnrichedRecipe, 0, len(s.recipeOrder))
	for _, slug := range s.recipeOrder {
		r, ok := s.recipes[slug]
		if !ok || (r.Status != "" && r.Status != "published") || (r.Hidden && !includeHidden) {
			continue
		}
		out = append(out, nutrition.Enrich(cloneRecipe(r), s.ingMap))
	}
	return out
}

func (s *MemoryStore) GetRecipe(slug string, includeHidden bool) (model.EnrichedRecipe, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	r, ok := s.recipes[slug]
	if !ok || (r.Hidden && !includeHidden) {
		return model.EnrichedRecipe{}, false
	}
	return nutrition.Enrich(cloneRecipe(r), s.ingMap), true
}

func (s *MemoryStore) AddRating(slug, userID, userName string, stars int, note string) (model.EnrichedRecipe, error) {
	if stars < 1 || stars > 5 {
		return model.EnrichedRecipe{}, errors.New("stars must be between 1 and 5")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	r, ok := s.recipes[slug]
	if !ok {
		return model.EnrichedRecipe{}, ErrNotFound
	}
	if userName == "" {
		userName = "Home cook"
	}
	s.ratings = append(s.ratings, model.RatingEntry{
		RecipeSlug: slug,
		UserID:     userID,
		UserName:   userName,
		Stars:      stars,
		Note:       strings.TrimSpace(note),
		CreatedAt:  time.Now().UTC(),
	})
	totalScore := r.Rating*float64(r.RatingCount) + float64(stars)
	r.RatingCount++
	r.Rating = math.Round((totalScore/float64(r.RatingCount))*10) / 10
	s.recipes[slug] = r
	return nutrition.Enrich(cloneRecipe(r), s.ingMap), nil
}

func (s *MemoryStore) ListRatings(slug string) []model.RatingEntry {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := []model.RatingEntry{}
	for i := len(s.ratings) - 1; i >= 0; i-- {
		if s.ratings[i].RecipeSlug == slug {
			out = append(out, s.ratings[i])
		}
	}
	return out
}

func (s *MemoryStore) CreateSubmission(sub model.Submission) model.Submission {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now().UTC()
	if sub.ID == "" {
		sub.ID = newID("sub")
	}
	if sub.Status == "" {
		sub.Status = "in_review"
	}
	exists := func(sl string) bool { _, ok := s.recipes[sl]; return ok }
	if sub.Recipe.Slug == "" || exists(sub.Recipe.Slug) {
		base := sub.Recipe.Slug
		if base == "" {
			base = sub.Recipe.Title.EN
		}
		sub.Recipe.Slug = uniqueSlug(base, exists)
	}
	normalizeSubmissionDefaults(&sub, now)
	s.submissions[sub.ID] = sub
	return sub
}

func normalizeSubmissionDefaults(sub *model.Submission, now time.Time) {
	if sub.Recipe.Author == "" {
		sub.Recipe.Author = sub.AuthorName
	}
	if sub.Recipe.Author == "" {
		sub.Recipe.Author = "Community cook"
	}
	if sub.Recipe.BaseServings <= 0 {
		sub.Recipe.BaseServings = 2
	}
	if sub.Recipe.Difficulty < 1 || sub.Recipe.Difficulty > 3 {
		sub.Recipe.Difficulty = 1
	}
	if sub.Recipe.Art.Kind == "" {
		sub.Recipe.Art = model.DishArt{Kind: "bowl", Color: "#d89c3a", Accent: "#b33a2b"}
	}
	if sub.Recipe.Region.EN == "" {
		sub.Recipe.Region = model.T{EN: "Home Kitchen", HI: "घर की रसोई"}
	}
	if len(sub.Recipe.Meal) == 0 {
		sub.Recipe.Meal = []string{"lunch", "dinner"}
	}
	sub.Recipe.Status = sub.Status
	if sub.Recipe.Version == 0 {
		sub.Recipe.Version = 1
	}
	sub.Recipe.CreatedAt = now
	sub.CreatedAt = now
	sub.UpdatedAt = now
}

func (s *MemoryStore) ListSubmissions() []model.Submission {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.Submission, 0, len(s.submissions))
	for _, sub := range s.submissions {
		out = append(out, sub)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt.After(out[j].CreatedAt) })
	return out
}

func (s *MemoryStore) ModerateSubmission(id, action, note, modName string) (model.Submission, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	sub, ok := s.submissions[id]
	if !ok {
		return model.Submission{}, ErrNotFound
	}
	now := time.Now().UTC()
	switch action {
	case "publish", "published", "approve":
		sub.Status = "published"
		sub.ReviewNote = note
		if sub.ReviewNote == "" {
			sub.ReviewNote = fmt.Sprintf("Approved by %s", modName)
		}
		r := cloneRecipe(sub.Recipe)
		r.Status = "published"
		r.Version++
		r.CreatedAt = now
		r.Slug = uniqueSlug(r.Slug, func(sl string) bool { _, ok := s.recipes[sl]; return ok })
		sub.Recipe.Slug = r.Slug
		s.recipes[r.Slug] = r
		s.recipeOrder = append([]string{r.Slug}, s.recipeOrder...)
	case "needs_changes":
		sub.Status = "needs_changes"
		sub.ReviewNote = note
	case "reject", "rejected":
		sub.Status = "rejected"
		sub.ReviewNote = note
	default:
		return model.Submission{}, fmt.Errorf("invalid moderation action %q", action)
	}
	sub.UpdatedAt = now
	s.submissions[id] = sub
	return sub, nil
}

func (s *MemoryStore) CreateEditSuggestion(slug, proposerID, proposerName, reason string, after model.EditSnapshot) (model.EditSuggestion, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	r, ok := s.recipes[slug]
	if !ok {
		return model.EditSuggestion{}, ErrNotFound
	}
	now := time.Now().UTC()
	if after.Title.EN == "" {
		after.Title = r.Title
	}
	if after.BaseServings <= 0 {
		after.BaseServings = r.BaseServings
	}
	if len(after.Groups) == 0 {
		after.Groups = r.Groups
	}
	if len(after.Steps) == 0 {
		after.Steps = r.Steps
	}
	edit := model.EditSuggestion{
		ID:           newID("edit"),
		RecipeSlug:   r.Slug,
		RecipeTitle:  r.Title,
		ProposerID:   proposerID,
		ProposerName: proposerName,
		OwnerName:    r.Author,
		Reason:       strings.TrimSpace(reason),
		Before:       model.EditSnapshot{Title: r.Title, BaseServings: r.BaseServings, Groups: r.Groups, Steps: r.Steps},
		After:        after,
		Status:       "pending",
		CreatedAt:    now,
		DeadlineAt:   now.Add(14 * 24 * time.Hour),
	}
	s.edits[edit.ID] = edit
	return edit, nil
}

func (s *MemoryStore) ListEditSuggestions() []model.EditSuggestion {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.EditSuggestion, 0, len(s.edits))
	for _, e := range s.edits {
		out = append(out, e)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt.After(out[j].CreatedAt) })
	return out
}

func (s *MemoryStore) SimulateExpireEdit(id string) (model.EditSuggestion, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	edit, ok := s.edits[id]
	if !ok {
		return model.EditSuggestion{}, ErrNotFound
	}
	edit.DeadlineAt = time.Now().UTC().Add(-time.Hour)
	if edit.Status == "pending" {
		edit.Status = "escalated"
	}
	s.edits[id] = edit
	return edit, nil
}

func (s *MemoryStore) ResolveEditSuggestion(id, action, resolverName, note string) (model.EditSuggestion, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	edit, ok := s.edits[id]
	if !ok {
		return model.EditSuggestion{}, ErrNotFound
	}
	switch action {
	case "approve", "approved":
		edit.Status = "approved"
		if r, exists := s.recipes[edit.RecipeSlug]; exists {
			r.Title = edit.After.Title
			r.BaseServings = edit.After.BaseServings
			r.Groups = edit.After.Groups
			r.Steps = edit.After.Steps
			r.Version++
			s.recipes[edit.RecipeSlug] = r
		}
	case "reject", "rejected":
		edit.Status = "rejected"
	default:
		return model.EditSuggestion{}, fmt.Errorf("invalid edit action %q", action)
	}
	edit.ResolvedBy = resolverName
	edit.ResolutionNote = note
	s.edits[id] = edit
	return edit, nil
}

func (s *MemoryStore) CreateReport(slug, reporterID, reporterName, reason, details string) (model.Report, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	r, ok := s.recipes[slug]
	if !ok {
		return model.Report{}, false, ErrNotFound
	}
	rep := model.Report{
		ID:           newID("rep"),
		RecipeSlug:   r.Slug,
		RecipeTitle:  r.Title,
		ReporterID:   reporterID,
		ReporterName: reporterName,
		Reason:       reason,
		Details:      strings.TrimSpace(details),
		Status:       "open",
		CreatedAt:    time.Now().UTC(),
	}
	s.reports[rep.ID] = rep
	distinct := make(map[string]bool)
	for _, existing := range s.reports {
		if existing.RecipeSlug == slug && existing.Status == "open" {
			distinct[existing.ReporterID] = true
		}
	}
	r.ReportCount = len(distinct)
	autoHidden := false
	if r.ReportCount >= 3 && !r.Hidden {
		r.Hidden = true
		autoHidden = true
	}
	s.recipes[slug] = r
	return rep, autoHidden, nil
}

func (s *MemoryStore) ListReports() []model.Report {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.Report, 0, len(s.reports))
	for _, rep := range s.reports {
		out = append(out, rep)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt.After(out[j].CreatedAt) })
	return out
}

func (s *MemoryStore) ResolveReport(id, action string) (model.Report, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	rep, ok := s.reports[id]
	if !ok {
		return model.Report{}, ErrNotFound
	}
	switch action {
	case "dismiss", "dismissed":
		rep.Status = "dismissed"
		s.reports[id] = rep
		if r, exists := s.recipes[rep.RecipeSlug]; exists {
			openDistinct := make(map[string]bool)
			hasActioned := false
			for _, other := range s.reports {
				if other.RecipeSlug != rep.RecipeSlug {
					continue
				}
				if other.Status == "open" {
					openDistinct[other.ReporterID] = true
				}
				if other.Status == "actioned" {
					hasActioned = true
				}
			}
			r.ReportCount = len(openDistinct)
			if !hasActioned && len(openDistinct) < 3 {
				r.Hidden = false
			}
			s.recipes[rep.RecipeSlug] = r
		}
	case "hide", "actioned":
		rep.Status = "actioned"
		s.reports[id] = rep
		if r, exists := s.recipes[rep.RecipeSlug]; exists {
			r.Hidden = true
			s.recipes[rep.RecipeSlug] = r
		}
	default:
		return model.Report{}, fmt.Errorf("invalid report action %q", action)
	}
	return rep, nil
}

func (s *MemoryStore) SaveImportJob(job model.ImportJob) {
	normalizeImportJob(&job)
	s.mu.Lock()
	defer s.mu.Unlock()
	s.imports[job.ID] = job
}

func (s *MemoryStore) GetImportJob(id string) (model.ImportJob, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	job, ok := s.imports[id]
	return job, ok
}

func (s *MemoryStore) CacheURL(url, jobID string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.urlCache[url] = jobID
}

func (s *MemoryStore) LookupCachedURL(url string) (model.ImportJob, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	jobID, ok := s.urlCache[url]
	if !ok {
		return model.ImportJob{}, false
	}
	job, exists := s.imports[jobID]
	return job, exists
}

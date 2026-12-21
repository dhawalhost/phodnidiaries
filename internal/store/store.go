package store

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"math"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/dhawalhost/phodnidiaries/data"
	"github.com/dhawalhost/phodnidiaries/internal/model"
	"github.com/dhawalhost/phodnidiaries/internal/nutrition"
)

var (
	ErrNotFound = errors.New("not found")
)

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

// Store holds all prototype data in memory, initialized from embedded JSON seed files.
// In MVP production this is backed by Postgres (see migrations/001_initial_schema.sql).
type Store struct {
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
}

// New initializes a Store from data.FS.
func New() (*Store, error) {
	s := &Store{
		ingMap:      make(map[string]model.Ingredient),
		recipes:     make(map[string]model.Recipe),
		submissions: make(map[string]model.Submission),
		edits:       make(map[string]model.EditSuggestion),
		reports:     make(map[string]model.Report),
		imports:     make(map[string]model.ImportJob),
		urlCache:    make(map[string]string),
	}

	ingBytes, err := data.FS.ReadFile("ingredients.json")
	if err != nil {
		return nil, fmt.Errorf("read ingredients.json: %w", err)
	}
	if err := json.Unmarshal(ingBytes, &s.ingredients); err != nil {
		return nil, fmt.Errorf("parse ingredients.json: %w", err)
	}
	for _, ing := range s.ingredients {
		s.ingMap[ing.ID] = ing
	}

	glossBytes, err := data.FS.ReadFile("glossary.json")
	if err != nil {
		return nil, fmt.Errorf("read glossary.json: %w", err)
	}
	if err := json.Unmarshal(glossBytes, &s.glossary); err != nil {
		return nil, fmt.Errorf("parse glossary.json: %w", err)
	}

	preferredOrder := []string{
		"kanda-poha",
		"dal-tadka",
		"jeera-rice",
		"paneer-bhurji",
		"masala-omelette",
		"chicken-curry",
	}
	files, err := fs.Glob(data.FS, "recipes/*.json")
	if err != nil {
		return nil, fmt.Errorf("glob recipes: %w", err)
	}
	now := time.Now().UTC()
	for i, f := range files {
		rb, err := data.FS.ReadFile(f)
		if err != nil {
			return nil, fmt.Errorf("read %s: %w", f, err)
		}
		var r model.Recipe
		if err := json.Unmarshal(rb, &r); err != nil {
			return nil, fmt.Errorf("parse %s: %w", f, err)
		}
		r.Status = "published"
		if r.Version == 0 {
			r.Version = 1
		}
		if r.CreatedAt.IsZero() {
			r.CreatedAt = now.Add(-time.Duration(len(files)-i) * 24 * time.Hour)
		}
		if r.Slug == "dal-tadka" {
			r.SponsoredBy = "Desi Cow Ghee Co."
		}
		s.recipes[r.Slug] = r
	}
	for _, slug := range preferredOrder {
		if _, ok := s.recipes[slug]; ok {
			s.recipeOrder = append(s.recipeOrder, slug)
		}
	}
	for slug := range s.recipes {
		found := false
		for _, o := range s.recipeOrder {
			if o == slug {
				found = true
				break
			}
		}
		if !found {
			s.recipeOrder = append(s.recipeOrder, slug)
		}
	}

	// Seed one pending edit suggestion on dal-tadka so the owner approval & 14-day escalation flow is ready to test.
	if dal, ok := s.recipes["dal-tadka"]; ok {
		after := cloneRecipe(dal)
		if len(after.Steps) > 0 {
			after.Steps[0].Text.EN = after.Steps[0].Text.EN + " Drain completely before pressure cooking so the dal cooks evenly."
			after.Steps[0].Text.HI = after.Steps[0].Text.HI + " दाल बराबर पके, इसके लिए प्रेशर कुक करने से पहले पानी अच्छी तरह छान लें।"
		}
		id := "edit-seed-1"
		s.edits[id] = model.EditSuggestion{
			ID:           id,
			RecipeSlug:   dal.Slug,
			RecipeTitle:  dal.Title,
			ProposerID:   "meena",
			ProposerName: "Meena (Contributor)",
			OwnerName:    dal.Author,
			Reason:       "Added a quick beginner tip to drain the soaked dal evenly before adding fresh water.",
			Before: model.EditSnapshot{
				Title:        dal.Title,
				BaseServings: dal.BaseServings,
				Groups:       dal.Groups,
				Steps:        dal.Steps,
			},
			After: model.EditSnapshot{
				Title:        after.Title,
				BaseServings: after.BaseServings,
				Groups:       after.Groups,
				Steps:        after.Steps,
			},
			Status:     "pending",
			CreatedAt:  now.Add(-2 * 24 * time.Hour),
			DeadlineAt: now.Add(12 * 24 * time.Hour),
		}
	}

	return s, nil
}

// Ingredients returns a copy of the ingredients master list.
func (s *Store) Ingredients() []model.Ingredient {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.Ingredient, len(s.ingredients))
	copy(out, s.ingredients)
	return out
}

// IngredientMap returns a shallow copy of the ingredient lookup map.
func (s *Store) IngredientMap() map[string]model.Ingredient {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make(map[string]model.Ingredient, len(s.ingMap))
	for k, v := range s.ingMap {
		out[k] = v
	}
	return out
}

// Glossary returns a copy of the glossary terms.
func (s *Store) Glossary() []model.GlossaryTerm {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.GlossaryTerm, len(s.glossary))
	copy(out, s.glossary)
	return out
}

// ListPublishedRecipes returns published enriched recipes. Hidden recipes are omitted unless includeHidden is true.
func (s *Store) ListPublishedRecipes(includeHidden bool) []model.EnrichedRecipe {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.EnrichedRecipe, 0, len(s.recipeOrder))
	for _, slug := range s.recipeOrder {
		r, ok := s.recipes[slug]
		if !ok {
			continue
		}
		if r.Status != "" && r.Status != "published" {
			continue
		}
		if r.Hidden && !includeHidden {
			continue
		}
		out = append(out, nutrition.Enrich(cloneRecipe(r), s.ingMap))
	}
	return out
}

// GetRecipe returns a published recipe (including hidden only if requested).
func (s *Store) GetRecipe(slug string, includeHidden bool) (model.EnrichedRecipe, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	r, ok := s.recipes[slug]
	if !ok {
		return model.EnrichedRecipe{}, false
	}
	if r.Hidden && !includeHidden {
		return model.EnrichedRecipe{}, false
	}
	return nutrition.Enrich(cloneRecipe(r), s.ingMap), true
}

// AddRating adds a cook-mode rating and recomputes the recipe average.
func (s *Store) AddRating(slug, userID, userName string, stars int, note string) (model.EnrichedRecipe, error) {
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
	entry := model.RatingEntry{
		RecipeSlug: slug,
		UserID:     userID,
		UserName:   userName,
		Stars:      stars,
		Note:       strings.TrimSpace(note),
		CreatedAt:  time.Now().UTC(),
	}
	s.ratings = append(s.ratings, entry)

	totalScore := r.Rating*float64(r.RatingCount) + float64(stars)
	r.RatingCount++
	r.Rating = math.Round((totalScore/float64(r.RatingCount))*10) / 10
	s.recipes[slug] = r
	return nutrition.Enrich(cloneRecipe(r), s.ingMap), nil
}

// ListRatings returns ratings for a recipe newest-first.
func (s *Store) ListRatings(slug string) []model.RatingEntry {
	s.mu.RLock()
	defer s.mu.RUnlock()
	var out []model.RatingEntry
	for i := len(s.ratings) - 1; i >= 0; i-- {
		if s.ratings[i].RecipeSlug == slug {
			out = append(out, s.ratings[i])
		}
	}
	return out
}

func uniqueSlug(base string, existing map[string]model.Recipe) string {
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
	if _, exists := existing[slug]; !exists {
		return slug
	}
	for i := 2; i < 1000; i++ {
		cand := fmt.Sprintf("%s-%d", slug, i)
		if _, exists := existing[cand]; !exists {
			return cand
		}
	}
	return slug + "-" + newID("r")
}

// CreateSubmission saves a new contributor submission in "in_review" state.
func (s *Store) CreateSubmission(sub model.Submission) model.Submission {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now().UTC()
	if sub.ID == "" {
		sub.ID = newID("sub")
	}
	if sub.Status == "" {
		sub.Status = "in_review"
	}
	if sub.Recipe.Slug == "" {
		sub.Recipe.Slug = uniqueSlug(sub.Recipe.Title.EN, s.recipes)
	} else if _, exists := s.recipes[sub.Recipe.Slug]; exists {
		sub.Recipe.Slug = uniqueSlug(sub.Recipe.Slug, s.recipes)
	}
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
	sub.Recipe.Version = 1
	sub.Recipe.CreatedAt = now
	sub.CreatedAt = now
	sub.UpdatedAt = now
	s.submissions[sub.ID] = sub
	return sub
}

// ListSubmissions returns all submissions newest-first.
func (s *Store) ListSubmissions() []model.Submission {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.Submission, 0, len(s.submissions))
	for _, sub := range s.submissions {
		out = append(out, sub)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	return out
}

// ModerateSubmission updates a submission status and publishes it into live recipes when approved.
func (s *Store) ModerateSubmission(id, action, note, modName string) (model.Submission, error) {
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
		if r.Version == 0 {
			r.Version = 1
		} else {
			r.Version++
		}
		r.CreatedAt = now
		r.Slug = uniqueSlug(r.Slug, s.recipes)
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

// CreateEditSuggestion creates a new community edit suggestion with a 14-day deadline.
func (s *Store) CreateEditSuggestion(slug, proposerID, proposerName, reason string, after model.EditSnapshot) (model.EditSuggestion, error) {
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
		Before: model.EditSnapshot{
			Title:        r.Title,
			BaseServings: r.BaseServings,
			Groups:       r.Groups,
			Steps:        r.Steps,
		},
		After:      after,
		Status:     "pending",
		CreatedAt:  now,
		DeadlineAt: now.Add(14 * 24 * time.Hour),
	}
	s.edits[edit.ID] = edit
	return edit, nil
}

// ListEditSuggestions returns all edit suggestions newest-first.
func (s *Store) ListEditSuggestions() []model.EditSuggestion {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.EditSuggestion, 0, len(s.edits))
	for _, e := range s.edits {
		out = append(out, e)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	return out
}

// SimulateExpireEdit moves an edit's deadline into the past and marks it escalated for moderator review.
func (s *Store) SimulateExpireEdit(id string) (model.EditSuggestion, error) {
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

// ResolveEditSuggestion approves or rejects an edit suggestion and applies approved edits to the live recipe.
func (s *Store) ResolveEditSuggestion(id, action, resolverName, note string) (model.EditSuggestion, error) {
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
			if r.Version == 0 {
				r.Version = 1
			}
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

// CreateReport records a report and hides the recipe if 3 distinct reporters have reported it.
func (s *Store) CreateReport(slug, reporterID, reporterName, reason, details string) (model.Report, bool, error) {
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

// ListReports returns all reports newest-first.
func (s *Store) ListReports() []model.Report {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.Report, 0, len(s.reports))
	for _, rep := range s.reports {
		out = append(out, rep)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	return out
}

// ResolveReport marks a report dismissed (and unhides recipe if no remaining actioned reports) or actioned (keeps hidden).
func (s *Store) ResolveReport(id, action string) (model.Report, error) {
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
		// If dismissing clears open reports below 3 and none are actioned, unhide recipe.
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

// SaveImportJob saves or updates an ImportJob.
func (s *Store) SaveImportJob(job model.ImportJob) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.imports[job.ID] = job
}

// GetImportJob retrieves an ImportJob by ID.
func (s *Store) GetImportJob(id string) (model.ImportJob, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	job, ok := s.imports[id]
	return job, ok
}

// CacheURL stores a cached import job ID for a fetched URL.
func (s *Store) CacheURL(url, jobID string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.urlCache[url] = jobID
}

// LookupCachedURL returns a previously cached import job if available.
func (s *Store) LookupCachedURL(url string) (model.ImportJob, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	jobID, ok := s.urlCache[url]
	if !ok {
		return model.ImportJob{}, false
	}
	job, exists := s.imports[jobID]
	return job, exists
}

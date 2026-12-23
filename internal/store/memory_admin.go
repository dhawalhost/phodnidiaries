package store

import (
	"errors"
	"sort"
	"strings"
	"time"

	"github.com/dhawalhost/phodnidiaries/internal/model"
	"github.com/dhawalhost/phodnidiaries/internal/nutrition"
)

func (s *MemoryStore) ListUsers() []model.User {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.User, 0, len(s.users))
	for _, u := range s.users {
		u.Allergies = nonNilSlice(u.Allergies)
		out = append(out, u)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	return out
}

func (s *MemoryStore) UpdateUserRole(userID, level string) (model.User, error) {
	if !validContributorLevels[level] {
		return model.User{}, errors.New("level must be one of: new, contributor, trusted, moderator, super_admin")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	u, ok := s.users[userID]
	if !ok {
		return model.User{}, ErrNotFound
	}
	if u.ContributorLevel == "super_admin" && level != "super_admin" {
		adminCount := 0
		for _, other := range s.users {
			if other.ContributorLevel == "super_admin" {
				adminCount++
			}
		}
		if adminCount <= 1 {
			return model.User{}, ErrLastSuperAdmin
		}
	}
	u.ContributorLevel = level
	s.users[userID] = u
	return u, nil
}

func (s *MemoryStore) RevokeUserSessions(userID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for k, sess := range s.sessions {
		if sess.userID == userID {
			delete(s.sessions, k)
		}
	}
	return nil
}

func (s *MemoryStore) AdminUpdateRecipe(slug string, hidden *bool, sponsoredBy *string) (model.EnrichedRecipe, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	r, ok := s.recipes[slug]
	if !ok {
		return model.EnrichedRecipe{}, ErrNotFound
	}
	if hidden != nil {
		r.Hidden = *hidden
	}
	if sponsoredBy != nil {
		r.SponsoredBy = strings.TrimSpace(*sponsoredBy)
	}
	s.recipes[slug] = r
	return nutrition.Enrich(cloneRecipe(r), s.ingMap), nil
}

func (s *MemoryStore) AdminDeleteRecipe(slug string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.recipes[slug]; !ok {
		return ErrNotFound
	}
	delete(s.recipes, slug)
	nextOrder := s.recipeOrder[:0]
	for _, sl := range s.recipeOrder {
		if sl != slug {
			nextOrder = append(nextOrder, sl)
		}
	}
	s.recipeOrder = nextOrder
	return nil
}

func (s *MemoryStore) GetSettings() model.AdminSettings {
	s.mu.RLock()
	defer s.mu.RUnlock()
	cfg := s.settings
	cfg.Ads.BlockedCategories = append([]string{}, nonNilSlice(s.settings.Ads.BlockedCategories)...)
	return cfg
}

func (s *MemoryStore) SaveSettings(cfg model.AdminSettings, _ string) (model.AdminSettings, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	cfg.Ads.BlockedCategories = append([]string{}, nonNilSlice(cfg.Ads.BlockedCategories)...)
	s.settings = cfg
	return cfg, nil
}

func (s *MemoryStore) ListAdSlots() []model.AdSlot {
	s.mu.RLock()
	defer s.mu.RUnlock()
	order := map[string]int{
		"feed":                     1,
		"recipe_after_ingredients": 2,
		"recipe_before_community":  3,
	}
	out := make([]model.AdSlot, 0, len(s.adSlots))
	for _, sl := range s.adSlots {
		out = append(out, sl)
	}
	sort.Slice(out, func(i, j int) bool {
		oi, oj := order[out[i].Placement], order[out[j].Placement]
		if oi != oj {
			return oi < oj
		}
		return out[i].ID < out[j].ID
	})
	return out
}

func (s *MemoryStore) UpsertAdSlot(slot model.AdSlot) (model.AdSlot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	slot.UnitCode = strings.TrimSpace(slot.UnitCode)
	slot.UpdatedAt = time.Now().UTC()
	s.adSlots[slot.ID] = slot
	return slot, nil
}

func (s *MemoryStore) ListSponsors() []model.Sponsor {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.Sponsor, 0, len(s.sponsors))
	for _, sp := range s.sponsors {
		out = append(out, sp)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].IsActive != out[j].IsActive {
			return out[i].IsActive
		}
		return out[i].ActiveFrom.After(out[j].ActiveFrom)
	})
	return out
}

func (s *MemoryStore) CreateSponsor(sp model.Sponsor) (model.Sponsor, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if sp.ID == "" {
		sp.ID = newID("sp")
	}
	if sp.ActiveFrom.IsZero() {
		sp.ActiveFrom = time.Now().UTC()
	}
	if sp.Placement == "" {
		sp.Placement = "feed"
	}
	if sp.CTA.EN == "" {
		sp.CTA.EN = "Learn more"
	}
	if sp.CTA.HI == "" {
		sp.CTA.HI = "अधिक जानें"
	}
	s.sponsors[sp.ID] = sp
	return sp, nil
}

func (s *MemoryStore) UpdateSponsor(sp model.Sponsor) (model.Sponsor, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.sponsors[sp.ID]; !ok {
		return model.Sponsor{}, ErrNotFound
	}
	if sp.Placement == "" {
		sp.Placement = "feed"
	}
	if sp.CTA.EN == "" {
		sp.CTA.EN = "Learn more"
	}
	if sp.CTA.HI == "" {
		sp.CTA.HI = "अधिक जानें"
	}
	s.sponsors[sp.ID] = sp
	return sp, nil
}

func (s *MemoryStore) DeleteSponsor(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.sponsors[id]; !ok {
		return ErrNotFound
	}
	delete(s.sponsors, id)
	return nil
}

func (s *MemoryStore) ListPolicyDocuments() []model.PolicyDocument {
	s.mu.RLock()
	defer s.mu.RUnlock()
	order := []string{"privacy", "terms", "guidelines"}
	out := make([]model.PolicyDocument, 0, len(order))
	for _, k := range order {
		if d, ok := s.policies[k]; ok {
			out = append(out, d)
		}
	}
	return out
}

func (s *MemoryStore) GetPolicyDocument(kind string) (model.PolicyDocument, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	d, ok := s.policies[kind]
	return d, ok
}

func (s *MemoryStore) SavePolicyDocument(doc model.PolicyDocument, actorName string) (model.PolicyDocument, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if doc.SectionsEN == nil {
		doc.SectionsEN = []model.PolicySection{}
	}
	if doc.SectionsHI == nil {
		doc.SectionsHI = []model.PolicySection{}
	}
	prev, exists := s.policies[doc.Kind]
	if exists {
		doc.Version = prev.Version + 1
	} else {
		doc.Version = 1
	}
	if strings.TrimSpace(actorName) == "" {
		actorName = "Moderator"
	}
	doc.UpdatedByName = actorName
	doc.UpdatedAt = time.Now().UTC()
	s.policies[doc.Kind] = doc
	return doc, nil
}

func (s *MemoryStore) ListRecentImports(limit int) []model.ImportJob {
	if limit <= 0 {
		limit = 50
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.ImportJob, 0, len(s.imports))
	for _, j := range s.imports {
		j.Flags = nonNilSliceAny(j.Flags)
		j.Duplicates = nonNilSliceAny(j.Duplicates)
		j.SafetyWarnings = nonNilSliceAny(j.SafetyWarnings)
		out = append(out, j)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	if len(out) > limit {
		out = out[:limit]
	}
	return out
}

func nonNilSliceAny[T any](in []T) []T {
	if in == nil {
		return []T{}
	}
	return in
}

func (s *MemoryStore) RecordAuditLog(actorID, actorName, action, target, details string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	entry := model.AdminAuditLog{
		ID:        s.nextAuditID,
		ActorID:   actorID,
		ActorName: actorName,
		Action:    action,
		Target:    target,
		Details:   details,
		CreatedAt: time.Now().UTC(),
	}
	s.nextAuditID++
	s.auditLogs = append([]model.AdminAuditLog{entry}, s.auditLogs...)
	if len(s.auditLogs) > 500 {
		s.auditLogs = s.auditLogs[:500]
	}
}

func (s *MemoryStore) ListAuditLogs(limit int) []model.AdminAuditLog {
	if limit <= 0 {
		limit = 100
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	n := len(s.auditLogs)
	if n > limit {
		n = limit
	}
	out := make([]model.AdminAuditLog, n)
	copy(out, s.auditLogs[:n])
	return out
}

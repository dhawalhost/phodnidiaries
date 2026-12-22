package store

import (
	"errors"
	"strings"
	"time"

	"github.com/dhawalhost/phodnidiaries/internal/model"
)

func (s *MemoryStore) CreateUser(displayName, email, passwordHash, preferredLang string, consentAnalytics, consentAds bool, adminEmail string) (model.User, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	email = strings.ToLower(strings.TrimSpace(email))
	for _, u := range s.users {
		if strings.ToLower(u.Email) == email {
			return model.User{}, ErrEmailExists
		}
	}
	if preferredLang != "hi" {
		preferredLang = "en"
	}

	level := "new"
	if adminEmail != "" && strings.EqualFold(strings.TrimSpace(adminEmail), email) {
		level = "moderator"
	} else {
		hasMod := false
		for _, u := range s.users {
			if u.ContributorLevel == "moderator" {
				hasMod = true
				break
			}
		}
		if !hasMod {
			level = "moderator"
		}
	}

	now := time.Now().UTC()
	u := model.User{
		ID:                     newID("usr"),
		DisplayName:            strings.TrimSpace(displayName),
		Email:                  email,
		PreferredLang:          preferredLang,
		Allergies:              []string{},
		ContributorLevel:       level,
		ConsentAnalytics:       consentAnalytics,
		ConsentPersonalizedAds: consentAds,
		ConsentUpdatedAt:       &now,
		TermsAcceptedAt:        &now,
		AgeConfirmedAt:         &now,
		CreatedAt:              now,
	}
	s.users[u.ID] = u
	s.creds[u.ID] = passwordHash
	return u, nil
}

func (s *MemoryStore) GetUserAuthByEmail(email string) (model.User, string, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	email = strings.ToLower(strings.TrimSpace(email))
	for _, u := range s.users {
		if strings.ToLower(u.Email) == email {
			return u, s.creds[u.ID], nil
		}
	}
	return model.User{}, "", ErrNotFound
}

func (s *MemoryStore) CreateSession(userID, tokenHash, _ string, expiresAt time.Time) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sessions[tokenHash] = memSession{userID: userID, expiresAt: expiresAt}
	return nil
}

func (s *MemoryStore) GetSessionUser(tokenHash string) (model.User, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	sess, ok := s.sessions[tokenHash]
	if !ok || time.Now().UTC().After(sess.expiresAt) {
		return model.User{}, false
	}
	u, ok := s.users[sess.userID]
	return u, ok
}

func (s *MemoryStore) DeleteSession(tokenHash string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.sessions, tokenHash)
	return nil
}

func (s *MemoryStore) UpdateUser(userID, displayName, preferredLang, dietPref string, consentAnalytics, consentAds *bool) (model.User, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	u, ok := s.users[userID]
	if !ok {
		return model.User{}, ErrNotFound
	}
	if d := strings.TrimSpace(displayName); d != "" {
		u.DisplayName = d
	}
	if preferredLang == "en" || preferredLang == "hi" {
		u.PreferredLang = preferredLang
	}
	switch dietPref {
	case "none":
		u.DietPref = ""
	case "veg", "egg", "nonveg", "jain", "no_onion_garlic", "vegan":
		u.DietPref = dietPref
	}
	if consentAnalytics != nil {
		u.ConsentAnalytics = *consentAnalytics
	}
	if consentAds != nil {
		u.ConsentPersonalizedAds = *consentAds
	}
	now := time.Now().UTC()
	u.ConsentUpdatedAt = &now
	s.users[userID] = u
	return u, nil
}

func (s *MemoryStore) DeleteUserAccount(userID string, keepRecipes bool) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	u, ok := s.users[userID]
	if !ok {
		return ErrNotFound
	}
	for k, sess := range s.sessions {
		if sess.userID == userID {
			delete(s.sessions, k)
		}
	}
	delete(s.creds, userID)
	delete(s.users, userID)
	for slug, r := range s.recipes {
		if r.Author == u.DisplayName {
			r.Author = "Former member"
			if !keepRecipes {
				r.Hidden = true
			}
			s.recipes[slug] = r
		}
	}
	return nil
}

func (s *MemoryStore) PromoteUser(email, level string) (model.User, error) {
	if !validContributorLevels[level] {
		return model.User{}, errors.New("level must be one of: new, contributor, trusted, moderator")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	email = strings.ToLower(strings.TrimSpace(email))
	for id, u := range s.users {
		if strings.ToLower(u.Email) == email {
			u.ContributorLevel = level
			s.users[id] = u
			return u, nil
		}
	}
	return model.User{}, ErrNotFound
}

func (s *MemoryStore) CountUserImportsToday(userID string) int {
	s.mu.RLock()
	defer s.mu.RUnlock()
	cutoff := time.Now().UTC().Add(-24 * time.Hour)
	n := 0
	for _, j := range s.imports {
		if j.UserID == userID && j.CreatedAt.After(cutoff) {
			n++
		}
	}
	return n
}

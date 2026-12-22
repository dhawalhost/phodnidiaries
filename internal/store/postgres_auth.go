package store

import (
	"errors"
	"strings"
	"time"

	"github.com/dhawalhost/phodnidiaries/internal/model"
	"github.com/jackc/pgx/v5"
)

var validContributorLevels = map[string]bool{
	"new":         true,
	"contributor": true,
	"trusted":     true,
	"moderator":   true,
	"super_admin": true,
}

func isEmailInList(email string, allowlist []string) bool {
	target := strings.ToLower(strings.TrimSpace(email))
	if target == "" {
		return false
	}
	for _, entry := range allowlist {
		if strings.ToLower(strings.TrimSpace(entry)) == target {
			return true
		}
	}
	return false
}

func (s *PostgresStore) CreateUser(displayName, email, passwordHash, preferredLang string, consentAnalytics, consentAds bool, superAdminEmails []string) (model.User, error) {
	ctx, cancel := s.bg()
	defer cancel()

	email = strings.ToLower(strings.TrimSpace(email))
	displayName = strings.TrimSpace(displayName)
	if preferredLang != "hi" {
		preferredLang = "en"
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.User{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Reject duplicate active email.
	var exists int
	if err := tx.QueryRow(ctx, `SELECT 1 FROM user_contacts WHERE LOWER(email) = $1`, email).Scan(&exists); err == nil {
		return model.User{}, ErrEmailExists
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return model.User{}, err
	}

	// Only explicitly allowlisted internal emails get super_admin on signup.
	// Everyone else starts as "new" unless promoted by an existing super_admin or CLI.
	level := "new"
	if isEmailInList(email, superAdminEmails) {
		level = "super_admin"
	}

	now := time.Now().UTC()
	var u model.User
	var dietPref *string
	if err := tx.QueryRow(ctx, `
		INSERT INTO users (display_name, preferred_lang, contributor_level, consent_analytics, consent_personalized_ads, consent_updated_at, age_confirmed_at, terms_accepted_at, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $6, $6, $6)
		RETURNING id::text, display_name, preferred_lang, diet_pref, allergies, contributor_level,
		          consent_analytics, consent_personalized_ads, consent_updated_at, terms_accepted_at, age_confirmed_at, created_at
	`, displayName, preferredLang, level, consentAnalytics, consentAds, now).Scan(
		&u.ID, &u.DisplayName, &u.PreferredLang, &dietPref, &u.Allergies, &u.ContributorLevel,
		&u.ConsentAnalytics, &u.ConsentPersonalizedAds, &u.ConsentUpdatedAt, &u.TermsAcceptedAt, &u.AgeConfirmedAt, &u.CreatedAt,
	); err != nil {
		return model.User{}, err
	}
	u.DietPref = strVal(dietPref)
	u.Allergies = nonNilSlice(u.Allergies)
	u.Email = email

	if _, err := tx.Exec(ctx, `
		INSERT INTO user_contacts (user_id, email, updated_at)
		VALUES ($1::uuid, $2, $3)
	`, u.ID, email, now); err != nil {
		return model.User{}, ErrEmailExists
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO user_credentials (user_id, password_hash, updated_at)
		VALUES ($1::uuid, $2, $3)
	`, u.ID, passwordHash, now); err != nil {
		return model.User{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return model.User{}, err
	}
	return u, nil
}

func (s *PostgresStore) GetUserAuthByEmail(email string) (model.User, string, error) {
	ctx, cancel := s.bg()
	defer cancel()

	email = strings.ToLower(strings.TrimSpace(email))
	var u model.User
	var dietPref *string
	var hash string
	err := s.pool.QueryRow(ctx, `
		SELECT u.id::text, u.display_name, c.email, u.preferred_lang, u.diet_pref, u.allergies, u.contributor_level,
		       u.consent_analytics, u.consent_personalized_ads, u.consent_updated_at, u.terms_accepted_at, u.age_confirmed_at, u.created_at,
		       cr.password_hash
		FROM user_contacts c
		JOIN users u ON u.id = c.user_id
		JOIN user_credentials cr ON cr.user_id = u.id
		WHERE LOWER(c.email) = $1 AND u.deleted_at IS NULL
	`, email).Scan(
		&u.ID, &u.DisplayName, &u.Email, &u.PreferredLang, &dietPref, &u.Allergies, &u.ContributorLevel,
		&u.ConsentAnalytics, &u.ConsentPersonalizedAds, &u.ConsentUpdatedAt, &u.TermsAcceptedAt, &u.AgeConfirmedAt, &u.CreatedAt,
		&hash,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.User{}, "", ErrNotFound
		}
		return model.User{}, "", err
	}
	u.DietPref = strVal(dietPref)
	u.Allergies = nonNilSlice(u.Allergies)
	return u, hash, nil
}

func (s *PostgresStore) CreateSession(userID, tokenHash, userAgent string, expiresAt time.Time) error {
	ctx, cancel := s.bg()
	defer cancel()
	if len(userAgent) > 256 {
		userAgent = userAgent[:256]
	}
	_, err := s.pool.Exec(ctx, `
		INSERT INTO user_sessions (token_hash, user_id, expires_at, user_agent)
		VALUES ($1, $2::uuid, $3, $4)
	`, tokenHash, userID, expiresAt, userAgent)
	return err
}

func (s *PostgresStore) GetSessionUser(tokenHash string) (model.User, bool) {
	ctx, cancel := s.bg()
	defer cancel()

	var u model.User
	var dietPref *string
	var email *string
	err := s.pool.QueryRow(ctx, `
		SELECT u.id::text, u.display_name, c.email, u.preferred_lang, u.diet_pref, u.allergies, u.contributor_level,
		       u.consent_analytics, u.consent_personalized_ads, u.consent_updated_at, u.terms_accepted_at, u.age_confirmed_at, u.created_at
		FROM user_sessions s
		JOIN users u ON u.id = s.user_id
		LEFT JOIN user_contacts c ON c.user_id = u.id
		WHERE s.token_hash = $1 AND s.expires_at > now() AND u.deleted_at IS NULL
	`, tokenHash).Scan(
		&u.ID, &u.DisplayName, &email, &u.PreferredLang, &dietPref, &u.Allergies, &u.ContributorLevel,
		&u.ConsentAnalytics, &u.ConsentPersonalizedAds, &u.ConsentUpdatedAt, &u.TermsAcceptedAt, &u.AgeConfirmedAt, &u.CreatedAt,
	)
	if err != nil {
		return model.User{}, false
	}
	u.Email = strVal(email)
	u.DietPref = strVal(dietPref)
	u.Allergies = nonNilSlice(u.Allergies)
	return u, true
}

func (s *PostgresStore) DeleteSession(tokenHash string) error {
	ctx, cancel := s.bg()
	defer cancel()
	_, err := s.pool.Exec(ctx, `DELETE FROM user_sessions WHERE token_hash = $1`, tokenHash)
	return err
}

func (s *PostgresStore) UpdateUser(userID, displayName, preferredLang, dietPref string, consentAnalytics, consentAds *bool) (model.User, error) {
	ctx, cancel := s.bg()
	defer cancel()

	var curName, curLang string
	var curDiet *string
	var curAnalytics, curAds bool
	if err := s.pool.QueryRow(ctx, `
		SELECT display_name, preferred_lang, diet_pref, consent_analytics, consent_personalized_ads
		FROM users WHERE id = $1::uuid AND deleted_at IS NULL
	`, userID).Scan(&curName, &curLang, &curDiet, &curAnalytics, &curAds); err != nil {
		return model.User{}, ErrNotFound
	}

	if d := strings.TrimSpace(displayName); d != "" {
		curName = d
	}
	if preferredLang == "en" || preferredLang == "hi" {
		curLang = preferredLang
	}
	var nextDiet *string
	switch dietPref {
	case "":
		nextDiet = curDiet
	case "none":
		nextDiet = nil
	case "veg", "egg", "nonveg", "jain", "no_onion_garlic", "vegan":
		dp := dietPref
		nextDiet = &dp
	default:
		nextDiet = curDiet
	}
	if consentAnalytics != nil {
		curAnalytics = *consentAnalytics
	}
	if consentAds != nil {
		curAds = *consentAds
	}

	now := time.Now().UTC()
	var u model.User
	var outDiet *string
	var email *string
	err := s.pool.QueryRow(ctx, `
		UPDATE users
		SET display_name = $2,
		    preferred_lang = $3,
		    diet_pref = $4,
		    consent_analytics = $5,
		    consent_personalized_ads = $6,
		    consent_updated_at = $7
		WHERE id = $1::uuid AND deleted_at IS NULL
		RETURNING id::text, display_name, preferred_lang, diet_pref, allergies, contributor_level,
		          consent_analytics, consent_personalized_ads, consent_updated_at, terms_accepted_at, age_confirmed_at, created_at,
		          (SELECT email FROM user_contacts WHERE user_id = users.id)
	`, userID, curName, curLang, nextDiet, curAnalytics, curAds, now).Scan(
		&u.ID, &u.DisplayName, &u.PreferredLang, &outDiet, &u.Allergies, &u.ContributorLevel,
		&u.ConsentAnalytics, &u.ConsentPersonalizedAds, &u.ConsentUpdatedAt, &u.TermsAcceptedAt, &u.AgeConfirmedAt, &u.CreatedAt, &email,
	)
	if err != nil {
		return model.User{}, err
	}
	u.DietPref = strVal(outDiet)
	u.Email = strVal(email)
	u.Allergies = nonNilSlice(u.Allergies)
	return u, nil
}

func (s *PostgresStore) DeleteUserAccount(userID string, keepRecipes bool) error {
	ctx, cancel := s.bg()
	defer cancel()

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Grab current display name to optionally anonymize or hide authored recipes.
	var displayName string
	if err := tx.QueryRow(ctx, `SELECT display_name FROM users WHERE id = $1::uuid AND deleted_at IS NULL`, userID).Scan(&displayName); err != nil {
		return ErrNotFound
	}

	// Revoke all sessions, remove credentials and PII contacts.
	if _, err := tx.Exec(ctx, `DELETE FROM user_sessions WHERE user_id = $1::uuid`, userID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM user_credentials WHERE user_id = $1::uuid`, userID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM user_contacts WHERE user_id = $1::uuid`, userID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM saved_recipes WHERE user_id = $1::uuid`, userID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM shopping_items WHERE user_id = $1::uuid`, userID); err != nil {
		return err
	}

	if keepRecipes {
		_, _ = tx.Exec(ctx, `UPDATE recipes SET author_display_name = 'Former member' WHERE owner_id = $1::uuid OR author_display_name = $2`, userID, displayName)
	} else {
		_, _ = tx.Exec(ctx, `UPDATE recipes SET is_hidden = TRUE, author_display_name = 'Former member' WHERE owner_id = $1::uuid OR author_display_name = $2`, userID, displayName)
	}

	_, err = tx.Exec(ctx, `
		UPDATE users
		SET display_name = 'Former member',
		    consent_analytics = FALSE,
		    consent_personalized_ads = FALSE,
		    deleted_at = now()
		WHERE id = $1::uuid
	`, userID)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s *PostgresStore) PromoteUser(email, level string) (model.User, error) {
	if !validContributorLevels[level] {
		return model.User{}, errors.New("level must be one of: new, contributor, trusted, moderator, super_admin")
	}
	ctx, cancel := s.bg()
	defer cancel()

	email = strings.ToLower(strings.TrimSpace(email))
	var u model.User
	var dietPref *string
	err := s.pool.QueryRow(ctx, `
		UPDATE users u
		SET contributor_level = $2
		FROM user_contacts c
		WHERE c.user_id = u.id AND LOWER(c.email) = $1 AND u.deleted_at IS NULL
		RETURNING u.id::text, u.display_name, c.email, u.preferred_lang, u.diet_pref, u.allergies, u.contributor_level,
		          u.consent_analytics, u.consent_personalized_ads, u.consent_updated_at, u.terms_accepted_at, u.age_confirmed_at, u.created_at
	`, email, level).Scan(
		&u.ID, &u.DisplayName, &u.Email, &u.PreferredLang, &dietPref, &u.Allergies, &u.ContributorLevel,
		&u.ConsentAnalytics, &u.ConsentPersonalizedAds, &u.ConsentUpdatedAt, &u.TermsAcceptedAt, &u.AgeConfirmedAt, &u.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.User{}, ErrNotFound
		}
		return model.User{}, err
	}
	u.DietPref = strVal(dietPref)
	u.Allergies = nonNilSlice(u.Allergies)
	return u, nil
}

func (s *PostgresStore) CountUserImportsToday(userID string) int {
	ctx, cancel := s.bg()
	defer cancel()
	var n int
	_ = s.pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM imports
		WHERE user_ref = $1 AND created_at >= now() - interval '24 hours'
	`, userID).Scan(&n)
	return n
}

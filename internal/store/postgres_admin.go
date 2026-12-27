package store

import (
	"encoding/json"
	"errors"
	"log"
	"strings"
	"time"

	"github.com/dhawalhost/phodnidiaries/internal/model"
	"github.com/jackc/pgx/v5"
)

func (s *PostgresStore) ListUsers() []model.User {
	ctx, cancel := s.bg()
	defer cancel()

	rows, err := s.pool.Query(ctx, `
		SELECT u.id::text, u.display_name, c.email, u.preferred_lang, u.diet_pref, u.allergies, u.contributor_level,
		       u.consent_analytics, u.consent_personalized_ads, u.consent_updated_at, u.terms_accepted_at, u.age_confirmed_at, u.created_at
		FROM users u
		LEFT JOIN user_contacts c ON c.user_id = u.id
		WHERE u.deleted_at IS NULL
		ORDER BY u.created_at DESC
	`)
	if err != nil {
		log.Printf("store: ListUsers error: %v", err)
		return []model.User{}
	}
	defer rows.Close()

	out := []model.User{}
	for rows.Next() {
		var u model.User
		var dietPref, email *string
		if err := rows.Scan(
			&u.ID, &u.DisplayName, &email, &u.PreferredLang, &dietPref, &u.Allergies, &u.ContributorLevel,
			&u.ConsentAnalytics, &u.ConsentPersonalizedAds, &u.ConsentUpdatedAt, &u.TermsAcceptedAt, &u.AgeConfirmedAt, &u.CreatedAt,
		); err != nil {
			continue
		}
		u.Email = strVal(email)
		u.DietPref = strVal(dietPref)
		u.Allergies = nonNilSlice(u.Allergies)
		out = append(out, u)
	}
	return out
}

func (s *PostgresStore) UpdateUserRole(userID, level string) (model.User, error) {
	if !validContributorLevels[level] {
		return model.User{}, errors.New("level must be one of: new, contributor, trusted, moderator, super_admin")
	}
	ctx, cancel := s.bg()
	defer cancel()

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.User{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var curLevel string
	if err := tx.QueryRow(ctx, `
		SELECT contributor_level FROM users WHERE id = $1::uuid AND deleted_at IS NULL FOR UPDATE
	`, userID).Scan(&curLevel); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.User{}, ErrNotFound
		}
		return model.User{}, err
	}

	if curLevel == "super_admin" && level != "super_admin" {
		var adminCount int
		if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM users WHERE contributor_level = 'super_admin' AND deleted_at IS NULL`).Scan(&adminCount); err != nil {
			return model.User{}, err
		}
		if adminCount <= 1 {
			return model.User{}, ErrLastSuperAdmin
		}
	}

	var u model.User
	var dietPref, email *string
	if err := tx.QueryRow(ctx, `
		UPDATE users u
		SET contributor_level = $2
		WHERE u.id = $1::uuid AND u.deleted_at IS NULL
		RETURNING u.id::text, u.display_name, u.preferred_lang, u.diet_pref, u.allergies, u.contributor_level,
		          u.consent_analytics, u.consent_personalized_ads, u.consent_updated_at, u.terms_accepted_at, u.age_confirmed_at, u.created_at,
		          (SELECT email FROM user_contacts WHERE user_id = u.id)
	`, userID, level).Scan(
		&u.ID, &u.DisplayName, &u.PreferredLang, &dietPref, &u.Allergies, &u.ContributorLevel,
		&u.ConsentAnalytics, &u.ConsentPersonalizedAds, &u.ConsentUpdatedAt, &u.TermsAcceptedAt, &u.AgeConfirmedAt, &u.CreatedAt, &email,
	); err != nil {
		return model.User{}, err
	}
	u.DietPref = strVal(dietPref)
	u.Email = strVal(email)
	u.Allergies = nonNilSlice(u.Allergies)

	if err := tx.Commit(ctx); err != nil {
		return model.User{}, err
	}
	return u, nil
}

func (s *PostgresStore) RevokeUserSessions(userID string) error {
	ctx, cancel := s.bg()
	defer cancel()
	_, err := s.pool.Exec(ctx, `DELETE FROM user_sessions WHERE user_id = $1::uuid`, userID)
	return err
}

func (s *PostgresStore) AdminUpdateRecipe(slug string, hidden *bool, sponsoredBy *string) (model.EnrichedRecipe, error) {
	ctx, cancel := s.bg()
	defer cancel()

	var curHidden bool
	var curSponsored *string
	if err := s.pool.QueryRow(ctx, `SELECT is_hidden, sponsored_by FROM recipes WHERE slug = $1`, slug).Scan(&curHidden, &curSponsored); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.EnrichedRecipe{}, ErrNotFound
		}
		return model.EnrichedRecipe{}, err
	}

	nextHidden := curHidden
	if hidden != nil {
		nextHidden = *hidden
	}
	nextSponsored := curSponsored
	if sponsoredBy != nil {
		trimmed := strings.TrimSpace(*sponsoredBy)
		if trimmed == "" {
			nextSponsored = nil
		} else {
			nextSponsored = &trimmed
		}
	}

	if _, err := s.pool.Exec(ctx, `
		UPDATE recipes SET is_hidden = $2, sponsored_by = $3, updated_at = now()
		WHERE slug = $1
	`, slug, nextHidden, nextSponsored); err != nil {
		return model.EnrichedRecipe{}, err
	}

	rec, ok := s.GetRecipe(slug, true)
	if !ok {
		return model.EnrichedRecipe{}, ErrNotFound
	}
	return rec, nil
}

func (s *PostgresStore) AdminDeleteRecipe(slug string) error {
	ctx, cancel := s.bg()
	defer cancel()
	tag, err := s.pool.Exec(ctx, `DELETE FROM recipes WHERE slug = $1`, slug)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *PostgresStore) GetSettings() model.AdminSettings {
	ctx, cancel := s.bg()
	defer cancel()

	cfg := DefaultAdminSettings()
	rows, err := s.pool.Query(ctx, `SELECT key, value FROM app_settings`)
	if err != nil {
		return cfg
	}
	defer rows.Close()

	for rows.Next() {
		var key string
		var raw []byte
		if err := rows.Scan(&key, &raw); err != nil {
			continue
		}
		switch key {
		case "ai":
			_ = json.Unmarshal(raw, &cfg.AI)
		case "ads":
			_ = json.Unmarshal(raw, &cfg.Ads)
		case "site":
			_ = json.Unmarshal(raw, &cfg.Site)
		}
	}
	cfg.Ads.BlockedCategories = nonNilSlice(cfg.Ads.BlockedCategories)
	if cfg.AI.DailyImportLimit <= 0 {
		cfg.AI.DailyImportLimit = 20
	}
	if cfg.AI.DefaultProvider == "" {
		cfg.AI.DefaultProvider = "auto"
	}
	if strings.TrimSpace(cfg.AI.AnthropicModel) == "" {
		cfg.AI.AnthropicModel = model.DefaultAnthropicModel
	}
	if strings.TrimSpace(cfg.AI.GeminiModel) == "" {
		cfg.AI.GeminiModel = model.DefaultGeminiModel
	}
	if cfg.Ads.MaxFeedFrequency <= 0 {
		cfg.Ads.MaxFeedFrequency = 8
	}
	if cfg.Site.AutoPublishThreshold < 0 {
		cfg.Site.AutoPublishThreshold = 3
	}
	return cfg
}

func (s *PostgresStore) SaveSettings(cfg model.AdminSettings, actorID string) (model.AdminSettings, error) {
	ctx, cancel := s.bg()
	defer cancel()

	cfg.Ads.BlockedCategories = nonNilSlice(cfg.Ads.BlockedCategories)
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.AdminSettings{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var actorPtr *string
	if strings.TrimSpace(actorID) != "" {
		actorPtr = &actorID
	}

	entries := map[string]any{
		"ai":   cfg.AI,
		"ads":  cfg.Ads,
		"site": cfg.Site,
	}
	for k, v := range entries {
		raw, err := json.Marshal(v)
		if err != nil {
			return model.AdminSettings{}, err
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO app_settings (key, value, updated_by, updated_at)
			VALUES ($1, $2::jsonb, $3::uuid, now())
			ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()
		`, k, string(raw), actorPtr); err != nil {
			return model.AdminSettings{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return model.AdminSettings{}, err
	}
	return cfg, nil
}

func (s *PostgresStore) ListAdSlots() []model.AdSlot {
	ctx, cancel := s.bg()
	defer cancel()

	rows, err := s.pool.Query(ctx, `
		SELECT id, placement, provider, unit_code, enabled, updated_at
		FROM ad_slots
		ORDER BY CASE placement
			WHEN 'feed' THEN 1
			WHEN 'recipe_after_ingredients' THEN 2
			WHEN 'recipe_before_community' THEN 3
			ELSE 9
		END, id
	`)
	if err != nil {
		return DefaultAdSlots()
	}
	defer rows.Close()

	out := []model.AdSlot{}
	for rows.Next() {
		var sl model.AdSlot
		var unit *string
		if err := rows.Scan(&sl.ID, &sl.Placement, &sl.Provider, &unit, &sl.Enabled, &sl.UpdatedAt); err != nil {
			continue
		}
		sl.UnitCode = strVal(unit)
		out = append(out, sl)
	}
	if len(out) == 0 {
		return DefaultAdSlots()
	}
	return out
}

func (s *PostgresStore) UpsertAdSlot(slot model.AdSlot) (model.AdSlot, error) {
	ctx, cancel := s.bg()
	defer cancel()

	var unit *string
	err := s.pool.QueryRow(ctx, `
		INSERT INTO ad_slots (id, placement, provider, unit_code, enabled, updated_at)
		VALUES ($1, $2, $3, $4, $5, now())
		ON CONFLICT (id) DO UPDATE SET
			placement = EXCLUDED.placement,
			provider = EXCLUDED.provider,
			unit_code = EXCLUDED.unit_code,
			enabled = EXCLUDED.enabled,
			updated_at = now()
		RETURNING id, placement, provider, unit_code, enabled, updated_at
	`, slot.ID, slot.Placement, slot.Provider, strings.TrimSpace(slot.UnitCode), slot.Enabled).Scan(
		&slot.ID, &slot.Placement, &slot.Provider, &unit, &slot.Enabled, &slot.UpdatedAt,
	)
	if err != nil {
		return model.AdSlot{}, err
	}
	slot.UnitCode = strVal(unit)
	return slot, nil
}

func (s *PostgresStore) ListSponsors() []model.Sponsor {
	ctx, cancel := s.bg()
	defer cancel()

	rows, err := s.pool.Query(ctx, `
		SELECT sp.id::text, sp.brand_name, sp.campaign_label, sp.tagline_en, sp.tagline_hi, sp.cta_en, sp.cta_hi,
		       sp.target_url, sp.placement, COALESCE(r.slug, ''), sp.active_from, sp.active_until, sp.is_active, sp.category
		FROM sponsors sp
		LEFT JOIN recipes r ON r.id = sp.recipe_id
		ORDER BY sp.is_active DESC, sp.active_from DESC
	`)
	if err != nil {
		log.Printf("store: ListSponsors error: %v", err)
		return []model.Sponsor{}
	}
	defer rows.Close()

	out := []model.Sponsor{}
	for rows.Next() {
		var sp model.Sponsor
		if err := rows.Scan(
			&sp.ID, &sp.BrandName, &sp.CampaignLabel, &sp.Tagline.EN, &sp.Tagline.HI, &sp.CTA.EN, &sp.CTA.HI,
			&sp.TargetURL, &sp.Placement, &sp.RecipeSlug, &sp.ActiveFrom, &sp.ActiveUntil, &sp.IsActive, &sp.Category,
		); err != nil {
			continue
		}
		out = append(out, sp)
	}
	return out
}

func (s *PostgresStore) CreateSponsor(sp model.Sponsor) (model.Sponsor, error) {
	ctx, cancel := s.bg()
	defer cancel()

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

	var recipeID *string
	if slug := strings.TrimSpace(sp.RecipeSlug); slug != "" {
		var rid string
		if err := s.pool.QueryRow(ctx, `SELECT id::text FROM recipes WHERE slug = $1`, slug).Scan(&rid); err == nil {
			recipeID = &rid
		}
	}

	err := s.pool.QueryRow(ctx, `
		INSERT INTO sponsors (brand_name, campaign_label, tagline_en, tagline_hi, cta_en, cta_hi, target_url, placement, recipe_id, active_from, active_until, is_active, category)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::uuid, $10, $11, $12, $13)
		RETURNING id::text
	`, sp.BrandName, sp.CampaignLabel, sp.Tagline.EN, sp.Tagline.HI, sp.CTA.EN, sp.CTA.HI,
		sp.TargetURL, sp.Placement, recipeID, sp.ActiveFrom, sp.ActiveUntil, sp.IsActive, sp.Category).Scan(&sp.ID)
	if err != nil {
		return model.Sponsor{}, err
	}
	return sp, nil
}

func (s *PostgresStore) UpdateSponsor(sp model.Sponsor) (model.Sponsor, error) {
	ctx, cancel := s.bg()
	defer cancel()

	if sp.Placement == "" {
		sp.Placement = "feed"
	}
	if sp.CTA.EN == "" {
		sp.CTA.EN = "Learn more"
	}
	if sp.CTA.HI == "" {
		sp.CTA.HI = "अधिक जानें"
	}

	var recipeID *string
	if slug := strings.TrimSpace(sp.RecipeSlug); slug != "" {
		var rid string
		if err := s.pool.QueryRow(ctx, `SELECT id::text FROM recipes WHERE slug = $1`, slug).Scan(&rid); err == nil {
			recipeID = &rid
		}
	}

	tag, err := s.pool.Exec(ctx, `
		UPDATE sponsors
		SET brand_name = $2, campaign_label = $3, tagline_en = $4, tagline_hi = $5,
		    cta_en = $6, cta_hi = $7, target_url = $8, placement = $9, recipe_id = $10::uuid,
		    active_from = $11, active_until = $12, is_active = $13, category = $14
		WHERE id = $1::uuid
	`, sp.ID, sp.BrandName, sp.CampaignLabel, sp.Tagline.EN, sp.Tagline.HI, sp.CTA.EN, sp.CTA.HI,
		sp.TargetURL, sp.Placement, recipeID, sp.ActiveFrom, sp.ActiveUntil, sp.IsActive, sp.Category)
	if err != nil {
		return model.Sponsor{}, err
	}
	if tag.RowsAffected() == 0 {
		return model.Sponsor{}, ErrNotFound
	}
	return sp, nil
}

func (s *PostgresStore) DeleteSponsor(id string) error {
	ctx, cancel := s.bg()
	defer cancel()
	tag, err := s.pool.Exec(ctx, `DELETE FROM sponsors WHERE id = $1::uuid`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *PostgresStore) ListPolicyDocuments() []model.PolicyDocument {
	defaults := DefaultPolicyDocuments()
	byKind := make(map[string]model.PolicyDocument, len(defaults))
	order := []string{"privacy", "terms", "guidelines"}
	for _, d := range defaults {
		byKind[d.Kind] = d
	}

	ctx, cancel := s.bg()
	defer cancel()

	rows, err := s.pool.Query(ctx, `
		SELECT kind, eyebrow_en, eyebrow_hi, title_en, title_hi, sections_en, sections_hi, version, updated_by_name, updated_at
		FROM policy_documents
	`)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var doc model.PolicyDocument
			var secEN, secHI []byte
			if err := rows.Scan(
				&doc.Kind, &doc.Eyebrow.EN, &doc.Eyebrow.HI, &doc.Title.EN, &doc.Title.HI,
				&secEN, &secHI, &doc.Version, &doc.UpdatedByName, &doc.UpdatedAt,
			); err != nil {
				continue
			}
			_ = json.Unmarshal(secEN, &doc.SectionsEN)
			_ = json.Unmarshal(secHI, &doc.SectionsHI)
			if doc.SectionsEN == nil {
				doc.SectionsEN = []model.PolicySection{}
			}
			if doc.SectionsHI == nil {
				doc.SectionsHI = []model.PolicySection{}
			}
			byKind[doc.Kind] = doc
		}
	}

	out := make([]model.PolicyDocument, 0, len(order))
	for _, k := range order {
		if d, ok := byKind[k]; ok {
			out = append(out, d)
		}
	}
	return out
}

func (s *PostgresStore) GetPolicyDocument(kind string) (model.PolicyDocument, bool) {
	for _, d := range s.ListPolicyDocuments() {
		if d.Kind == kind {
			return d, true
		}
	}
	return model.PolicyDocument{}, false
}

func (s *PostgresStore) SavePolicyDocument(doc model.PolicyDocument, actorName string) (model.PolicyDocument, error) {
	ctx, cancel := s.bg()
	defer cancel()

	if doc.SectionsEN == nil {
		doc.SectionsEN = []model.PolicySection{}
	}
	if doc.SectionsHI == nil {
		doc.SectionsHI = []model.PolicySection{}
	}
	secEN, _ := json.Marshal(doc.SectionsEN)
	secHI, _ := json.Marshal(doc.SectionsHI)

	if strings.TrimSpace(actorName) == "" {
		actorName = "Moderator"
	}

	err := s.pool.QueryRow(ctx, `
		INSERT INTO policy_documents (kind, eyebrow_en, eyebrow_hi, title_en, title_hi, sections_en, sections_hi, version, updated_by_name, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, 1, $8, now())
		ON CONFLICT (kind) DO UPDATE SET
			eyebrow_en = EXCLUDED.eyebrow_en,
			eyebrow_hi = EXCLUDED.eyebrow_hi,
			title_en = EXCLUDED.title_en,
			title_hi = EXCLUDED.title_hi,
			sections_en = EXCLUDED.sections_en,
			sections_hi = EXCLUDED.sections_hi,
			version = policy_documents.version + 1,
			updated_by_name = EXCLUDED.updated_by_name,
			updated_at = now()
		RETURNING version, updated_by_name, updated_at
	`, doc.Kind, doc.Eyebrow.EN, doc.Eyebrow.HI, doc.Title.EN, doc.Title.HI, string(secEN), string(secHI), actorName).Scan(
		&doc.Version, &doc.UpdatedByName, &doc.UpdatedAt,
	)
	if err != nil {
		return model.PolicyDocument{}, err
	}
	return doc, nil
}

func (s *PostgresStore) ListRecentImports(limit int) []model.ImportJob {
	if limit <= 0 {
		limit = 50
	}
	ctx, cancel := s.bg()
	defer cancel()

	rows, err := s.pool.Query(ctx, `
		SELECT id, COALESCE(user_ref, ''), source_type, stage, stage_message_en, stage_message_hi,
		       COALESCE(model_used, ''), cost_usd, COALESCE(note, ''), COALESCE(error_text, ''),
		       created_at, completed_at
		FROM imports
		ORDER BY created_at DESC
		LIMIT $1
	`, limit)
	if err != nil {
		log.Printf("store: ListRecentImports error: %v", err)
		return []model.ImportJob{}
	}
	defer rows.Close()

	out := []model.ImportJob{}
	for rows.Next() {
		var j model.ImportJob
		if err := rows.Scan(
			&j.ID, &j.UserID, &j.SourceType, &j.Stage, &j.StageMessage.EN, &j.StageMessage.HI,
			&j.ModelUsed, &j.CostUSD, &j.Note, &j.Error, &j.CreatedAt, &j.CompletedAt,
		); err != nil {
			continue
		}
		j.Flags = []model.ImportFlag{}
		j.Duplicates = []model.DuplicateMatch{}
		j.SafetyWarnings = []model.SafetyWarning{}
		out = append(out, j)
	}
	return out
}

func (s *PostgresStore) RecordAuditLog(actorID, actorName, action, target, details string) {
	ctx, cancel := s.bg()
	defer cancel()

	var actorPtr *string
	if strings.TrimSpace(actorID) != "" {
		actorPtr = &actorID
	}
	if _, err := s.pool.Exec(ctx, `
		INSERT INTO admin_audit_logs (actor_id, actor_name, action, target, details)
		VALUES ($1::uuid, $2, $3, $4, $5)
	`, actorPtr, actorName, action, target, details); err != nil {
		log.Printf("store: RecordAuditLog error: %v", err)
	}
}

func (s *PostgresStore) ListAuditLogs(limit int) []model.AdminAuditLog {
	if limit <= 0 {
		limit = 100
	}
	ctx, cancel := s.bg()
	defer cancel()

	rows, err := s.pool.Query(ctx, `
		SELECT id, COALESCE(actor_id::text, ''), actor_name, action, target, details, created_at
		FROM admin_audit_logs
		ORDER BY created_at DESC
		LIMIT $1
	`, limit)
	if err != nil {
		log.Printf("store: ListAuditLogs error: %v", err)
		return []model.AdminAuditLog{}
	}
	defer rows.Close()

	out := []model.AdminAuditLog{}
	for rows.Next() {
		var l model.AdminAuditLog
		if err := rows.Scan(&l.ID, &l.ActorID, &l.ActorName, &l.Action, &l.Target, &l.Details, &l.CreatedAt); err != nil {
			continue
		}
		out = append(out, l)
	}
	return out
}

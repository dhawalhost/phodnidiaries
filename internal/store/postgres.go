package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"math"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/dhawalhost/phodnidiaries/internal/model"
	"github.com/dhawalhost/phodnidiaries/internal/nutrition"
	"github.com/dhawalhost/phodnidiaries/migrations"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// PostgresStore persists all Phodni Diaries data in PostgreSQL (Supabase or local Postgres).
type PostgresStore struct {
	pool *pgxpool.Pool

	importMu    sync.RWMutex
	importCache map[string]model.ImportJob
}

// NewPostgres connects to PostgreSQL using DATABASE_URL.
// Uses simple protocol so it works cleanly with Supabase PgBouncer transaction pooling as well as direct Postgres.
func NewPostgres(ctx context.Context, databaseURL string) (*PostgresStore, error) {
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("parse DATABASE_URL: %w", err)
	}
	cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	cfg.MaxConns = 10
	cfg.MinConns = 1

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("connect postgres: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping postgres: %w", err)
	}
	return &PostgresStore{
		pool:        pool,
		importCache: make(map[string]model.ImportJob),
	}, nil
}

// Close closes the underlying connection pool.
func (s *PostgresStore) Close() {
	s.pool.Close()
}

// Pool exposes the underlying pgxpool for running migrations or health checks.
func (s *PostgresStore) Pool() *pgxpool.Pool {
	return s.pool
}

// RunMigrations executes embedded *.sql files in lexical order against the database.
func RunMigrations(ctx context.Context, pool *pgxpool.Pool) error {
	files, err := fs.Glob(migrations.FS, "*.sql")
	if err != nil {
		return fmt.Errorf("glob migrations: %w", err)
	}
	sort.Strings(files)
	for _, f := range files {
		sqlBytes, err := fs.ReadFile(migrations.FS, f)
		if err != nil {
			return fmt.Errorf("read migration %s: %w", f, err)
		}
		if _, err := pool.Exec(ctx, string(sqlBytes)); err != nil {
			return fmt.Errorf("exec migration %s: %w", f, err)
		}
	}
	return nil
}

func (s *PostgresStore) bg() (context.Context, context.CancelFunc) {
	return context.WithTimeout(context.Background(), 20*time.Second)
}

func (s *PostgresStore) Ingredients() []model.Ingredient {
	ctx, cancel := s.bg()
	defer cancel()

	rows, err := s.pool.Query(ctx, `
		SELECT id, name_en, name_hi, food_group, source_table,
		       kcal, protein_g, carbs_g, fat_g, sat_fat_g, fibre_g, sugar_g, sodium_mg, iron_mg, calcium_mg, vit_c_mg,
		       diet_flags, allergens, density_g_per_ml, piece_name_en, piece_name_hi, is_pantry
		FROM ingredients_master
		ORDER BY id
	`)
	if err != nil {
		return nil
	}

	var list []model.Ingredient
	byID := make(map[string]int)
	for rows.Next() {
		var ing model.Ingredient
		var pieceEN, pieceHI *string
		var flags, allergens []string
		if err := rows.Scan(
			&ing.ID, &ing.Name.EN, &ing.Name.HI, &ing.Group, &ing.Source,
			&ing.Per100g.Kcal, &ing.Per100g.Protein, &ing.Per100g.Carbs, &ing.Per100g.Fat,
			&ing.Per100g.SatFat, &ing.Per100g.Fibre, &ing.Per100g.Sugar, &ing.Per100g.Sodium,
			&ing.Per100g.Iron, &ing.Per100g.Calcium, &ing.Per100g.VitC,
			&flags, &allergens, &ing.DensityGPerMl, &pieceEN, &pieceHI, &ing.Pantry,
		); err != nil {
			continue
		}
		ing.Flags = nonNilSlice(flags)
		ing.Allergens = nonNilSlice(allergens)
		ing.Aliases = []string{}
		ing.GramsPer = make(map[string]float64)
		if pieceEN != nil || pieceHI != nil {
			pt := model.T{}
			if pieceEN != nil {
				pt.EN = *pieceEN
			}
			if pieceHI != nil {
				pt.HI = *pieceHI
			}
			ing.PieceName = &pt
		}
		byID[ing.ID] = len(list)
		list = append(list, ing)
	}
	rows.Close()

	if aRows, err := s.pool.Query(ctx, `SELECT ingredient_id, alias FROM ingredient_aliases`); err == nil {
		for aRows.Next() {
			var id, alias string
			if err := aRows.Scan(&id, &alias); err == nil {
				if idx, ok := byID[id]; ok {
					list[idx].Aliases = append(list[idx].Aliases, alias)
				}
			}
		}
		aRows.Close()
	}

	if mRows, err := s.pool.Query(ctx, `SELECT ingredient_id, unit, grams_per_unit FROM measures WHERE ingredient_id IS NOT NULL AND grams_per_unit IS NOT NULL`); err == nil {
		for mRows.Next() {
			var id, unit string
			var g float64
			if err := mRows.Scan(&id, &unit, &g); err == nil {
				if idx, ok := byID[id]; ok {
					list[idx].GramsPer[unit] = g
				}
			}
		}
		mRows.Close()
	}

	return list
}

func (s *PostgresStore) IngredientMap() map[string]model.Ingredient {
	list := s.Ingredients()
	out := make(map[string]model.Ingredient, len(list))
	for _, ing := range list {
		out[ing.ID] = ing
	}
	return out
}

func (s *PostgresStore) Glossary() []model.GlossaryTerm {
	ctx, cancel := s.bg()
	defer cancel()
	rows, err := s.pool.Query(ctx, `SELECT id, word_en, word_hi, meaning_en, meaning_hi FROM glossary_terms ORDER BY id`)
	if err != nil {
		return nil
	}
	defer rows.Close()
	var out []model.GlossaryTerm
	for rows.Next() {
		var g model.GlossaryTerm
		if err := rows.Scan(&g.ID, &g.Word.EN, &g.Word.HI, &g.Meaning.EN, &g.Meaning.HI); err == nil {
			out = append(out, g)
		}
	}
	return out
}

func (s *PostgresStore) loadRecipeFromID(ctx context.Context, q interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}, recipeID string, r *model.Recipe) error {
	// Translations
	tRows, err := q.Query(ctx, `SELECT lang, title, description, utensils, before_you_start, auto_translated FROM recipe_translations WHERE recipe_id = $1`, recipeID)
	if err != nil {
		return err
	}
	var utEN, utHI, prepEN, prepHI []string
	for tRows.Next() {
		var lang, title, desc string
		var utRaw, prepRaw []byte
		var auto bool
		if err := tRows.Scan(&lang, &title, &desc, &utRaw, &prepRaw, &auto); err != nil {
			continue
		}
		if auto {
			r.AutoTranslated = true
		}
		if lang == "hi" {
			r.Title.HI = title
			r.Description.HI = desc
			_ = json.Unmarshal(utRaw, &utHI)
			_ = json.Unmarshal(prepRaw, &prepHI)
		} else {
			r.Title.EN = title
			r.Description.EN = desc
			_ = json.Unmarshal(utRaw, &utEN)
			_ = json.Unmarshal(prepRaw, &prepEN)
		}
	}
	tRows.Close()
	r.Utensils = zipBilingual(utEN, utHI)
	r.BeforeYouStart = zipBilingual(prepEN, prepHI)

	// Ingredients grouped by stage
	iRows, err := q.Query(ctx, `
		SELECT group_order, group_name_en, group_name_hi, ingredient_id, raw_name, qty, unit,
		       note_en, note_hi, sub_en, sub_hi, is_to_taste, is_optional, is_flagged
		FROM recipe_ingredients
		WHERE recipe_id = $1
		ORDER BY group_order, item_order
	`, recipeID)
	if err != nil {
		return err
	}
	groupIdx := make(map[int]int)
	for iRows.Next() {
		var goOrd int
		var gnEN, gnHI, unit string
		var ingID, rawName, noteEN, noteHI, subEN, subHI *string
		var qty float64
		var toTaste, optional, flagged bool
		if err := iRows.Scan(&goOrd, &gnEN, &gnHI, &ingID, &rawName, &qty, &unit, &noteEN, &noteHI, &subEN, &subHI, &toTaste, &optional, &flagged); err != nil {
			continue
		}
		idx, ok := groupIdx[goOrd]
		if !ok {
			idx = len(r.Groups)
			groupIdx[goOrd] = idx
			r.Groups = append(r.Groups, model.IngredientGroup{
				Name: model.T{EN: gnEN, HI: gnHI},
			})
		}
		item := model.RecipeItem{
			Qty:      qty,
			Unit:     unit,
			ToTaste:  toTaste,
			Optional: optional,
			Flagged:  flagged,
		}
		if ingID != nil {
			item.Ing = *ingID
		}
		if rawName != nil {
			item.RawName = *rawName
		}
		if noteEN != nil || noteHI != nil {
			item.Note = &model.T{EN: strVal(noteEN), HI: strVal(noteHI)}
		}
		if subEN != nil || subHI != nil {
			item.Sub = &model.T{EN: strVal(subEN), HI: strVal(subHI)}
		}
		r.Groups[idx].Items = append(r.Groups[idx].Items, item)
	}
	iRows.Close()

	// Steps
	sRows, err := q.Query(ctx, `
		SELECT text_en, text_hi, uses_ingredients, timer_sec, whistles, look_en, look_hi, fixes, glossary_terms, safety_en, safety_hi
		FROM steps
		WHERE recipe_id = $1
		ORDER BY step_order
	`, recipeID)
	if err != nil {
		return err
	}
	for sRows.Next() {
		var st model.Step
		var uses, terms []string
		var lookEN, lookHI, safetyEN, safetyHI *string
		var fixesRaw []byte
		if err := sRows.Scan(&st.Text.EN, &st.Text.HI, &uses, &st.TimerSec, &st.Whistles, &lookEN, &lookHI, &fixesRaw, &terms, &safetyEN, &safetyHI); err != nil {
			continue
		}
		st.Uses = nonNilSlice(uses)
		st.Terms = nonNilSlice(terms)
		if lookEN != nil || lookHI != nil {
			st.Look = &model.T{EN: strVal(lookEN), HI: strVal(lookHI)}
		}
		if safetyEN != nil || safetyHI != nil {
			st.Safety = &model.T{EN: strVal(safetyEN), HI: strVal(safetyHI)}
		}
		_ = json.Unmarshal(fixesRaw, &st.Fixes)
		r.Steps = append(r.Steps, st)
	}
	sRows.Close()
	return nil
}

func (s *PostgresStore) ListPublishedRecipes(includeHidden bool) []model.EnrichedRecipe {
	ctx, cancel := s.bg()
	defer cancel()

	query := `
		SELECT id::text, slug, author_display_name, status, current_version, base_servings,
		       prep_min, cook_min, difficulty, meals, region_en, region_hi, tags, keywords,
		       source_credit_url, photo_url, art_json, rating_avg, rating_count, is_hidden,
		       report_count, sponsored_by, created_at
		FROM recipes
		WHERE status = 'published'
	`
	if !includeHidden {
		query += ` AND NOT is_hidden`
	}
	query += ` ORDER BY created_at DESC, slug ASC`

	rows, err := s.pool.Query(ctx, query)
	if err != nil {
		return []model.EnrichedRecipe{}
	}
	type pair struct {
		id string
		r  model.Recipe
	}
	var pairs []pair
	for rows.Next() {
		var id string
		var r model.Recipe
		var meals, tags, keywords []string
		var sourceURL, photoURL, sponsored *string
		var artRaw []byte
		if err := rows.Scan(
			&id, &r.Slug, &r.Author, &r.Status, &r.Version, &r.BaseServings,
			&r.PrepMin, &r.CookMin, &r.Difficulty, &meals, &r.Region.EN, &r.Region.HI,
			&tags, &keywords, &sourceURL, &photoURL, &artRaw, &r.Rating, &r.RatingCount,
			&r.Hidden, &r.ReportCount, &sponsored, &r.CreatedAt,
		); err != nil {
			continue
		}
		r.Meal = nonNilSlice(meals)
		r.Tags = nonNilSlice(tags)
		r.Keywords = nonNilSlice(keywords)
		r.SourceCredit = strVal(sourceURL)
		r.PhotoDataURL = strVal(photoURL)
		r.SponsoredBy = strVal(sponsored)
		_ = json.Unmarshal(artRaw, &r.Art)
		pairs = append(pairs, pair{id: id, r: r})
	}
	rows.Close()

	if len(pairs) == 0 {
		return []model.EnrichedRecipe{}
	}

	idxByID := make(map[string]int, len(pairs))
	utENByID := make(map[string][]string, len(pairs))
	utHIByID := make(map[string][]string, len(pairs))
	prepENByID := make(map[string][]string, len(pairs))
	prepHIByID := make(map[string][]string, len(pairs))
	groupIdxByID := make(map[string]map[int]int, len(pairs))
	for i := range pairs {
		idxByID[pairs[i].id] = i
		groupIdxByID[pairs[i].id] = make(map[int]int)
	}

	// Batched query 2: all translations for published recipes
	if tRows, err := s.pool.Query(ctx, `
		SELECT t.recipe_id::text, t.lang, t.title, t.description, t.utensils, t.before_you_start, t.auto_translated
		FROM recipe_translations t
		JOIN recipes r ON r.id = t.recipe_id
		WHERE r.status = 'published' AND ($1 OR NOT r.is_hidden)
	`, includeHidden); err == nil {
		for tRows.Next() {
			var rid, lang, title, desc string
			var utRaw, prepRaw []byte
			var auto bool
			if err := tRows.Scan(&rid, &lang, &title, &desc, &utRaw, &prepRaw, &auto); err != nil {
				continue
			}
			i, ok := idxByID[rid]
			if !ok {
				continue
			}
			if auto {
				pairs[i].r.AutoTranslated = true
			}
			if lang == "hi" {
				pairs[i].r.Title.HI = title
				pairs[i].r.Description.HI = desc
				var u, p []string
				_ = json.Unmarshal(utRaw, &u)
				_ = json.Unmarshal(prepRaw, &p)
				utHIByID[rid] = u
				prepHIByID[rid] = p
			} else {
				pairs[i].r.Title.EN = title
				pairs[i].r.Description.EN = desc
				var u, p []string
				_ = json.Unmarshal(utRaw, &u)
				_ = json.Unmarshal(prepRaw, &p)
				utENByID[rid] = u
				prepENByID[rid] = p
			}
		}
		tRows.Close()
	}

	// Batched query 3: all recipe ingredients
	if iRows, err := s.pool.Query(ctx, `
		SELECT ri.recipe_id::text, ri.group_order, ri.group_name_en, ri.group_name_hi,
		       ri.ingredient_id, ri.raw_name, ri.qty, ri.unit,
		       ri.note_en, ri.note_hi, ri.sub_en, ri.sub_hi,
		       ri.is_to_taste, ri.is_optional, ri.is_flagged
		FROM recipe_ingredients ri
		JOIN recipes r ON r.id = ri.recipe_id
		WHERE r.status = 'published' AND ($1 OR NOT r.is_hidden)
		ORDER BY ri.recipe_id, ri.group_order, ri.item_order
	`, includeHidden); err == nil {
		for iRows.Next() {
			var rid, gnEN, gnHI, unit string
			var goOrd int
			var ingID, rawName, noteEN, noteHI, subEN, subHI *string
			var qty float64
			var toTaste, optional, flagged bool
			if err := iRows.Scan(&rid, &goOrd, &gnEN, &gnHI, &ingID, &rawName, &qty, &unit, &noteEN, &noteHI, &subEN, &subHI, &toTaste, &optional, &flagged); err != nil {
				continue
			}
			i, ok := idxByID[rid]
			if !ok {
				continue
			}
			gMap := groupIdxByID[rid]
			gIdx, exists := gMap[goOrd]
			if !exists {
				gIdx = len(pairs[i].r.Groups)
				gMap[goOrd] = gIdx
				pairs[i].r.Groups = append(pairs[i].r.Groups, model.IngredientGroup{
					Name: model.T{EN: gnEN, HI: gnHI},
				})
			}
			item := model.RecipeItem{
				Qty:      qty,
				Unit:     unit,
				ToTaste:  toTaste,
				Optional: optional,
				Flagged:  flagged,
			}
			if ingID != nil {
				item.Ing = *ingID
			}
			if rawName != nil {
				item.RawName = *rawName
			}
			if noteEN != nil || noteHI != nil {
				item.Note = &model.T{EN: strVal(noteEN), HI: strVal(noteHI)}
			}
			if subEN != nil || subHI != nil {
				item.Sub = &model.T{EN: strVal(subEN), HI: strVal(subHI)}
			}
			pairs[i].r.Groups[gIdx].Items = append(pairs[i].r.Groups[gIdx].Items, item)
		}
		iRows.Close()
	}

	// Batched query 4: all recipe steps
	if sRows, err := s.pool.Query(ctx, `
		SELECT st.recipe_id::text, st.text_en, st.text_hi, st.uses_ingredients,
		       st.timer_sec, st.whistles, st.look_en, st.look_hi,
		       st.fixes, st.glossary_terms, st.safety_en, st.safety_hi
		FROM steps st
		JOIN recipes r ON r.id = st.recipe_id
		WHERE r.status = 'published' AND ($1 OR NOT r.is_hidden)
		ORDER BY st.recipe_id, st.step_order
	`, includeHidden); err == nil {
		for sRows.Next() {
			var rid string
			var st model.Step
			var uses, terms []string
			var lookEN, lookHI, safetyEN, safetyHI *string
			var fixesRaw []byte
			if err := sRows.Scan(&rid, &st.Text.EN, &st.Text.HI, &uses, &st.TimerSec, &st.Whistles, &lookEN, &lookHI, &fixesRaw, &terms, &safetyEN, &safetyHI); err != nil {
				continue
			}
			i, ok := idxByID[rid]
			if !ok {
				continue
			}
			st.Uses = nonNilSlice(uses)
			st.Terms = nonNilSlice(terms)
			if lookEN != nil || lookHI != nil {
				st.Look = &model.T{EN: strVal(lookEN), HI: strVal(lookHI)}
			}
			if safetyEN != nil || safetyHI != nil {
				st.Safety = &model.T{EN: strVal(safetyEN), HI: strVal(safetyHI)}
			}
			_ = json.Unmarshal(fixesRaw, &st.Fixes)
			pairs[i].r.Steps = append(pairs[i].r.Steps, st)
		}
		sRows.Close()
	}

	ingMap := s.IngredientMap()
	out := make([]model.EnrichedRecipe, 0, len(pairs))
	for i := range pairs {
		rid := pairs[i].id
		pairs[i].r.Utensils = zipBilingual(utENByID[rid], utHIByID[rid])
		pairs[i].r.BeforeYouStart = zipBilingual(prepENByID[rid], prepHIByID[rid])
		out = append(out, nutrition.Enrich(pairs[i].r, ingMap))
	}
	return out
}

func (s *PostgresStore) GetRecipe(slug string, includeHidden bool) (model.EnrichedRecipe, bool) {
	ctx, cancel := s.bg()
	defer cancel()

	var id string
	var r model.Recipe
	var meals, tags, keywords []string
	var sourceURL, photoURL, sponsored *string
	var artRaw []byte
	err := s.pool.QueryRow(ctx, `
		SELECT id::text, slug, author_display_name, status, current_version, base_servings,
		       prep_min, cook_min, difficulty, meals, region_en, region_hi, tags, keywords,
		       source_credit_url, photo_url, art_json, rating_avg, rating_count, is_hidden,
		       report_count, sponsored_by, created_at
		FROM recipes
		WHERE slug = $1 AND ($2 OR NOT is_hidden)
	`, slug, includeHidden).Scan(
		&id, &r.Slug, &r.Author, &r.Status, &r.Version, &r.BaseServings,
		&r.PrepMin, &r.CookMin, &r.Difficulty, &meals, &r.Region.EN, &r.Region.HI,
		&tags, &keywords, &sourceURL, &photoURL, &artRaw, &r.Rating, &r.RatingCount,
		&r.Hidden, &r.ReportCount, &sponsored, &r.CreatedAt,
	)
	if err != nil {
		return model.EnrichedRecipe{}, false
	}
	r.Meal = nonNilSlice(meals)
	r.Tags = nonNilSlice(tags)
	r.Keywords = nonNilSlice(keywords)
	r.SourceCredit = strVal(sourceURL)
	r.PhotoDataURL = strVal(photoURL)
	r.SponsoredBy = strVal(sponsored)
	_ = json.Unmarshal(artRaw, &r.Art)

	if err := s.loadRecipeFromID(ctx, s.pool, id, &r); err != nil {
		return model.EnrichedRecipe{}, false
	}
	return nutrition.Enrich(r, s.IngredientMap()), true
}

func (s *PostgresStore) AddRating(slug, userID, userName string, stars int, note string) (model.EnrichedRecipe, error) {
	if stars < 1 || stars > 5 {
		return model.EnrichedRecipe{}, errors.New("stars must be between 1 and 5")
	}
	if userName == "" {
		userName = "Home cook"
	}
	ctx, cancel := s.bg()
	defer cancel()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.EnrichedRecipe{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var recipeID string
	var avg float64
	var count int
	if err := tx.QueryRow(ctx, `SELECT id::text, rating_avg, rating_count FROM recipes WHERE slug = $1 FOR UPDATE`, slug).Scan(&recipeID, &avg, &count); err != nil {
		return model.EnrichedRecipe{}, ErrNotFound
	}
	if _, err := tx.Exec(ctx, `INSERT INTO ratings (recipe_id, user_ref, user_name, stars, note) VALUES ($1, $2, $3, $4, $5)`,
		recipeID, userID, userName, stars, strings.TrimSpace(note)); err != nil {
		return model.EnrichedRecipe{}, err
	}
	newCount := count + 1
	newAvg := math.Round(((avg*float64(count)+float64(stars))/float64(newCount))*10) / 10
	if _, err := tx.Exec(ctx, `UPDATE recipes SET rating_avg = $2, rating_count = $3, updated_at = now() WHERE id = $1`,
		recipeID, newAvg, newCount); err != nil {
		return model.EnrichedRecipe{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return model.EnrichedRecipe{}, err
	}
	rec, _ := s.GetRecipe(slug, true)
	return rec, nil
}

func (s *PostgresStore) ListRatings(slug string) []model.RatingEntry {
	ctx, cancel := s.bg()
	defer cancel()
	rows, err := s.pool.Query(ctx, `
		SELECT r.slug, rt.user_ref, rt.user_name, rt.stars, COALESCE(rt.note, ''), rt.created_at
		FROM ratings rt
		JOIN recipes r ON r.id = rt.recipe_id
		WHERE r.slug = $1
		ORDER BY rt.created_at DESC
	`, slug)
	if err != nil {
		return []model.RatingEntry{}
	}
	defer rows.Close()
	out := []model.RatingEntry{}
	for rows.Next() {
		var e model.RatingEntry
		if err := rows.Scan(&e.RecipeSlug, &e.UserID, &e.UserName, &e.Stars, &e.Note, &e.CreatedAt); err == nil {
			out = append(out, e)
		}
	}
	return out
}

func (s *PostgresStore) CreateSubmission(sub model.Submission) model.Submission {
	ctx, cancel := s.bg()
	defer cancel()
	now := time.Now().UTC()
	if sub.ID == "" {
		sub.ID = newID("sub")
	}
	if sub.Status == "" {
		sub.Status = "in_review"
	}
	exists := func(sl string) bool {
		var x int
		return s.pool.QueryRow(ctx, `SELECT 1 FROM recipes WHERE slug = $1`, sl).Scan(&x) == nil
	}
	base := sub.Recipe.Slug
	if base == "" {
		base = sub.Recipe.Title.EN
	}
	sub.Recipe.Slug = uniqueSlug(base, exists)
	normalizeSubmissionDefaults(&sub, now)

	recRaw, _ := json.Marshal(sub.Recipe)
	warnRaw, _ := json.Marshal(nonNil(sub.SafetyWarnings))
	dupRaw, _ := json.Marshal(nonNil(sub.Duplicates))
	flagRaw, _ := json.Marshal(nonNil(sub.Flags))

	_, _ = s.pool.Exec(ctx, `
		INSERT INTO recipe_submissions (id, recipe_json, author_ref, author_name, status, review_note, safety_warnings, duplicates, flags, created_at, updated_at)
		VALUES ($1, $2::jsonb, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10, $11)
	`, sub.ID, string(recRaw), sub.AuthorID, sub.AuthorName, sub.Status, sub.ReviewNote, string(warnRaw), string(dupRaw), string(flagRaw), sub.CreatedAt, sub.UpdatedAt)
	return sub
}

func (s *PostgresStore) ListSubmissions() []model.Submission {
	ctx, cancel := s.bg()
	defer cancel()
	rows, err := s.pool.Query(ctx, `
		SELECT id, recipe_json, author_ref, author_name, status, COALESCE(review_note, ''), safety_warnings, duplicates, flags, created_at, updated_at
		FROM recipe_submissions
		ORDER BY created_at DESC
	`)
	if err != nil {
		return []model.Submission{}
	}
	defer rows.Close()
	out := []model.Submission{}
	for rows.Next() {
		var sub model.Submission
		var recRaw, warnRaw, dupRaw, flagRaw []byte
		if err := rows.Scan(&sub.ID, &recRaw, &sub.AuthorID, &sub.AuthorName, &sub.Status, &sub.ReviewNote, &warnRaw, &dupRaw, &flagRaw, &sub.CreatedAt, &sub.UpdatedAt); err != nil {
			continue
		}
		_ = json.Unmarshal(recRaw, &sub.Recipe)
		_ = json.Unmarshal(warnRaw, &sub.SafetyWarnings)
		_ = json.Unmarshal(dupRaw, &sub.Duplicates)
		_ = json.Unmarshal(flagRaw, &sub.Flags)
		out = append(out, sub)
	}
	return out
}

func (s *PostgresStore) ModerateSubmission(id, action, note, modName string) (model.Submission, error) {
	ctx, cancel := s.bg()
	defer cancel()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.Submission{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var sub model.Submission
	var recRaw, warnRaw, dupRaw, flagRaw []byte
	err = tx.QueryRow(ctx, `
		SELECT id, recipe_json, author_ref, author_name, status, COALESCE(review_note, ''), safety_warnings, duplicates, flags, created_at, updated_at
		FROM recipe_submissions WHERE id = $1 FOR UPDATE
	`, id).Scan(&sub.ID, &recRaw, &sub.AuthorID, &sub.AuthorName, &sub.Status, &sub.ReviewNote, &warnRaw, &dupRaw, &flagRaw, &sub.CreatedAt, &sub.UpdatedAt)
	if err != nil {
		return model.Submission{}, ErrNotFound
	}
	_ = json.Unmarshal(recRaw, &sub.Recipe)
	_ = json.Unmarshal(warnRaw, &sub.SafetyWarnings)
	_ = json.Unmarshal(dupRaw, &sub.Duplicates)
	_ = json.Unmarshal(flagRaw, &sub.Flags)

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
		r.Version = 1
		r.CreatedAt = now
		r.Slug = uniqueSlug(r.Slug, func(sl string) bool {
			var x int
			return tx.QueryRow(ctx, `SELECT 1 FROM recipes WHERE slug = $1`, sl).Scan(&x) == nil
		})
		if err := insertRecipeTx(ctx, tx, r); err != nil {
			return model.Submission{}, err
		}
		sub.Recipe.Slug = r.Slug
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
	updatedRecRaw, _ := json.Marshal(sub.Recipe)
	if _, err := tx.Exec(ctx, `UPDATE recipe_submissions SET status = $2, review_note = $3, recipe_json = $4::jsonb, updated_at = $5 WHERE id = $1`,
		sub.ID, sub.Status, sub.ReviewNote, string(updatedRecRaw), sub.UpdatedAt); err != nil {
		return model.Submission{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return model.Submission{}, err
	}
	return sub, nil
}

func insertRecipeTx(ctx context.Context, tx pgx.Tx, r model.Recipe) error {
	artRaw, _ := json.Marshal(r.Art)
	var recipeID string
	err := tx.QueryRow(ctx, `
		INSERT INTO recipes (slug, author_display_name, status, current_version, base_servings, prep_min, cook_min, difficulty, meals, region_en, region_hi, tags, keywords, source_credit_url, photo_url, art_json, rating_avg, rating_count, sponsored_by, created_at, updated_at)
		VALUES ($1, $2, 'published', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NULLIF($13,''), NULLIF($14,''), $15::jsonb, $16, $17, NULLIF($18,''), $19, $19)
		RETURNING id::text
	`, r.Slug, r.Author, max1(r.Version), max1(r.BaseServings), r.PrepMin, r.CookMin, clampDiff(r.Difficulty),
		nonNilSlice(r.Meal), r.Region.EN, r.Region.HI, nonNilSlice(r.Tags), nonNilSlice(r.Keywords),
		r.SourceCredit, r.PhotoDataURL, string(artRaw), r.Rating, r.RatingCount, r.SponsoredBy, r.CreatedAt,
	).Scan(&recipeID)
	if err != nil {
		return err
	}

	utEN, utHI := splitBilingual(r.Utensils)
	prepEN, prepHI := splitBilingual(r.BeforeYouStart)
	utENRaw, _ := json.Marshal(utEN)
	utHIRaw, _ := json.Marshal(utHI)
	prepENRaw, _ := json.Marshal(prepEN)
	prepHIRaw, _ := json.Marshal(prepHI)

	if _, err := tx.Exec(ctx, `
		INSERT INTO recipe_translations (recipe_id, lang, title, description, utensils, before_you_start, auto_translated)
		VALUES ($1, 'en', $2, $3, $4::jsonb, $5::jsonb, $6), ($1, 'hi', $7, $8, $9::jsonb, $10::jsonb, $6)
	`, recipeID, r.Title.EN, r.Description.EN, string(utENRaw), string(prepENRaw), r.AutoTranslated,
		r.Title.HI, r.Description.HI, string(utHIRaw), string(prepHIRaw)); err != nil {
		return err
	}
	if err := replaceRecipeContentTx(ctx, tx, recipeID, r.Groups, r.Steps); err != nil {
		return err
	}
	snapRaw, _ := json.Marshal(r)
	_, err = tx.Exec(ctx, `INSERT INTO recipe_versions (recipe_id, version, snapshot, change_summary) VALUES ($1, $2, $3::jsonb, 'Published')`,
		recipeID, max1(r.Version), string(snapRaw))
	return err
}

func replaceRecipeContentTx(ctx context.Context, tx pgx.Tx, recipeID string, groups []model.IngredientGroup, steps []model.Step) error {
	if _, err := tx.Exec(ctx, `DELETE FROM recipe_ingredients WHERE recipe_id = $1`, recipeID); err != nil {
		return err
	}
	for gi, g := range groups {
		for ii, it := range g.Items {
			var ingRef *string
			if it.Ing != "" && !strings.HasPrefix(it.Ing, "unmatched-") {
				var exists int
				if tx.QueryRow(ctx, `SELECT 1 FROM ingredients_master WHERE id = $1`, it.Ing).Scan(&exists) == nil {
					id := it.Ing
					ingRef = &id
				}
			}
			var noteEN, noteHI, subEN, subHI *string
			if it.Note != nil {
				noteEN = &it.Note.EN
				noteHI = &it.Note.HI
			}
			if it.Sub != nil {
				subEN = &it.Sub.EN
				subHI = &it.Sub.HI
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO recipe_ingredients (recipe_id, group_order, group_name_en, group_name_hi, item_order, ingredient_id, raw_name, qty, unit, note_en, note_hi, sub_en, sub_hi, is_to_taste, is_optional, is_flagged)
				VALUES ($1, $2, $3, $4, $5, $6, NULLIF($7,''), $8, $9, $10, $11, $12, $13, $14, $15, $16)
			`, recipeID, gi, g.Name.EN, g.Name.HI, ii, ingRef, it.RawName, it.Qty, it.Unit, noteEN, noteHI, subEN, subHI, it.ToTaste, it.Optional, it.Flagged); err != nil {
				return err
			}
		}
	}

	if _, err := tx.Exec(ctx, `DELETE FROM steps WHERE recipe_id = $1`, recipeID); err != nil {
		return err
	}
	for si, st := range steps {
		fixesRaw, _ := json.Marshal(nonNil(st.Fixes))
		var lookEN, lookHI, safetyEN, safetyHI *string
		if st.Look != nil {
			lookEN = &st.Look.EN
			lookHI = &st.Look.HI
		}
		if st.Safety != nil {
			safetyEN = &st.Safety.EN
			safetyHI = &st.Safety.HI
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO steps (recipe_id, step_order, text_en, text_hi, uses_ingredients, timer_sec, whistles, look_en, look_hi, fixes, glossary_terms, safety_en, safety_hi)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13)
		`, recipeID, si, st.Text.EN, st.Text.HI, nonNilSlice(st.Uses), st.TimerSec, st.Whistles, lookEN, lookHI, string(fixesRaw), nonNilSlice(st.Terms), safetyEN, safetyHI); err != nil {
			return err
		}
	}
	return nil
}

func (s *PostgresStore) CreateEditSuggestion(slug, proposerID, proposerName, reason string, after model.EditSnapshot) (model.EditSuggestion, error) {
	r, ok := s.GetRecipe(slug, true)
	if !ok {
		return model.EditSuggestion{}, ErrNotFound
	}
	ctx, cancel := s.bg()
	defer cancel()

	var recipeID string
	if err := s.pool.QueryRow(ctx, `SELECT id::text FROM recipes WHERE slug = $1`, slug).Scan(&recipeID); err != nil {
		return model.EditSuggestion{}, ErrNotFound
	}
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
	now := time.Now().UTC()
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
	befRaw, _ := json.Marshal(edit.Before)
	aftRaw, _ := json.Marshal(edit.After)
	if _, err := s.pool.Exec(ctx, `
		INSERT INTO edit_suggestions (id, recipe_id, recipe_slug, recipe_title_en, recipe_title_hi, proposer_ref, proposer_name, owner_name, reason, before_snapshot, after_snapshot, status, deadline_at, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, 'pending', $12, $13)
	`, edit.ID, recipeID, edit.RecipeSlug, edit.RecipeTitle.EN, edit.RecipeTitle.HI, edit.ProposerID, edit.ProposerName, edit.OwnerName, edit.Reason, string(befRaw), string(aftRaw), edit.DeadlineAt, edit.CreatedAt); err != nil {
		return model.EditSuggestion{}, err
	}
	return edit, nil
}

func (s *PostgresStore) ListEditSuggestions() []model.EditSuggestion {
	ctx, cancel := s.bg()
	defer cancel()
	rows, err := s.pool.Query(ctx, `
		SELECT id, recipe_slug, recipe_title_en, recipe_title_hi, proposer_ref, proposer_name, owner_name,
		       reason, before_snapshot, after_snapshot, status, created_at, deadline_at,
		       COALESCE(resolved_by, ''), COALESCE(resolution_note, '')
		FROM edit_suggestions
		ORDER BY created_at DESC
	`)
	if err != nil {
		return []model.EditSuggestion{}
	}
	defer rows.Close()
	out := []model.EditSuggestion{}
	for rows.Next() {
		var e model.EditSuggestion
		var befRaw, aftRaw []byte
		if err := rows.Scan(&e.ID, &e.RecipeSlug, &e.RecipeTitle.EN, &e.RecipeTitle.HI, &e.ProposerID, &e.ProposerName, &e.OwnerName,
			&e.Reason, &befRaw, &aftRaw, &e.Status, &e.CreatedAt, &e.DeadlineAt, &e.ResolvedBy, &e.ResolutionNote); err != nil {
			continue
		}
		_ = json.Unmarshal(befRaw, &e.Before)
		_ = json.Unmarshal(aftRaw, &e.After)
		out = append(out, e)
	}
	return out
}

func (s *PostgresStore) SimulateExpireEdit(id string) (model.EditSuggestion, error) {
	ctx, cancel := s.bg()
	defer cancel()
	tag, err := s.pool.Exec(ctx, `
		UPDATE edit_suggestions
		SET deadline_at = now() - INTERVAL '1 hour',
		    status = CASE WHEN status = 'pending' THEN 'escalated' ELSE status END
		WHERE id = $1
	`, id)
	if err != nil {
		return model.EditSuggestion{}, err
	}
	if tag.RowsAffected() == 0 {
		return model.EditSuggestion{}, ErrNotFound
	}
	for _, e := range s.ListEditSuggestions() {
		if e.ID == id {
			return e, nil
		}
	}
	return model.EditSuggestion{}, ErrNotFound
}

func (s *PostgresStore) ResolveEditSuggestion(id, action, resolverName, note string) (model.EditSuggestion, error) {
	ctx, cancel := s.bg()
	defer cancel()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.EditSuggestion{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var e model.EditSuggestion
	var recipeID string
	var befRaw, aftRaw []byte
	if err := tx.QueryRow(ctx, `
		SELECT id, recipe_id::text, recipe_slug, recipe_title_en, recipe_title_hi, proposer_ref, proposer_name, owner_name,
		       reason, before_snapshot, after_snapshot, status, created_at, deadline_at
		FROM edit_suggestions WHERE id = $1 FOR UPDATE
	`, id).Scan(&e.ID, &recipeID, &e.RecipeSlug, &e.RecipeTitle.EN, &e.RecipeTitle.HI, &e.ProposerID, &e.ProposerName, &e.OwnerName,
		&e.Reason, &befRaw, &aftRaw, &e.Status, &e.CreatedAt, &e.DeadlineAt); err != nil {
		return model.EditSuggestion{}, ErrNotFound
	}
	_ = json.Unmarshal(befRaw, &e.Before)
	_ = json.Unmarshal(aftRaw, &e.After)

	switch action {
	case "approve", "approved":
		e.Status = "approved"
		var newVersion int
		if err := tx.QueryRow(ctx, `UPDATE recipes SET base_servings = $2, current_version = current_version + 1, updated_at = now() WHERE id = $1 RETURNING current_version`,
			recipeID, max1(e.After.BaseServings)).Scan(&newVersion); err != nil {
			return model.EditSuggestion{}, err
		}
		if _, err := tx.Exec(ctx, `UPDATE recipe_translations SET title = $2 WHERE recipe_id = $1 AND lang = 'en'`, recipeID, e.After.Title.EN); err != nil {
			return model.EditSuggestion{}, err
		}
		if _, err := tx.Exec(ctx, `UPDATE recipe_translations SET title = $2 WHERE recipe_id = $1 AND lang = 'hi'`, recipeID, e.After.Title.HI); err != nil {
			return model.EditSuggestion{}, err
		}
		if err := replaceRecipeContentTx(ctx, tx, recipeID, e.After.Groups, e.After.Steps); err != nil {
			return model.EditSuggestion{}, err
		}
		_, _ = tx.Exec(ctx, `INSERT INTO recipe_versions (recipe_id, version, snapshot, change_summary) VALUES ($1, $2, $3::jsonb, $4)`,
			recipeID, newVersion, string(aftRaw), e.Reason)
	case "reject", "rejected":
		e.Status = "rejected"
	default:
		return model.EditSuggestion{}, fmt.Errorf("invalid edit action %q", action)
	}
	e.ResolvedBy = resolverName
	e.ResolutionNote = note
	if _, err := tx.Exec(ctx, `UPDATE edit_suggestions SET status = $2, resolved_by = $3, resolution_note = $4, resolved_at = now() WHERE id = $1`,
		e.ID, e.Status, e.ResolvedBy, e.ResolutionNote); err != nil {
		return model.EditSuggestion{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return model.EditSuggestion{}, err
	}
	return e, nil
}

func (s *PostgresStore) CreateReport(slug, reporterID, reporterName, reason, details string) (model.Report, bool, error) {
	ctx, cancel := s.bg()
	defer cancel()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.Report{}, false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var recipeID, titleEN, titleHI string
	var wasHidden bool
	if err := tx.QueryRow(ctx, `
		SELECT r.id::text, COALESCE(te.title, r.slug), COALESCE(th.title, r.slug), r.is_hidden
		FROM recipes r
		LEFT JOIN recipe_translations te ON te.recipe_id = r.id AND te.lang = 'en'
		LEFT JOIN recipe_translations th ON th.recipe_id = r.id AND th.lang = 'hi'
		WHERE r.slug = $1
		FOR UPDATE OF r
	`, slug).Scan(&recipeID, &titleEN, &titleHI, &wasHidden); err != nil {
		return model.Report{}, false, ErrNotFound
	}
	rep := model.Report{
		ID:           newID("rep"),
		RecipeSlug:   slug,
		RecipeTitle:  model.T{EN: titleEN, HI: titleHI},
		ReporterID:   reporterID,
		ReporterName: reporterName,
		Reason:       reason,
		Details:      strings.TrimSpace(details),
		Status:       "open",
		CreatedAt:    time.Now().UTC(),
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO reports (id, recipe_id, recipe_slug, recipe_title_en, recipe_title_hi, reporter_ref, reporter_name, reason, details, status, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'open', $10)
	`, rep.ID, recipeID, rep.RecipeSlug, rep.RecipeTitle.EN, rep.RecipeTitle.HI, rep.ReporterID, rep.ReporterName, rep.Reason, rep.Details, rep.CreatedAt); err != nil {
		return model.Report{}, false, err
	}
	var distinctCount int
	_ = tx.QueryRow(ctx, `SELECT count(DISTINCT reporter_ref) FROM reports WHERE recipe_id = $1 AND status = 'open'`, recipeID).Scan(&distinctCount)
	autoHidden := distinctCount >= 3 && !wasHidden
	_, _ = tx.Exec(ctx, `UPDATE recipes SET report_count = $2, is_hidden = is_hidden OR ($2 >= 3), updated_at = now() WHERE id = $1`, recipeID, distinctCount)
	if err := tx.Commit(ctx); err != nil {
		return model.Report{}, false, err
	}
	return rep, autoHidden, nil
}

func (s *PostgresStore) ListReports() []model.Report {
	ctx, cancel := s.bg()
	defer cancel()
	rows, err := s.pool.Query(ctx, `
		SELECT id, recipe_slug, recipe_title_en, recipe_title_hi, reporter_ref, reporter_name, reason, COALESCE(details, ''), status, created_at
		FROM reports
		ORDER BY created_at DESC
	`)
	if err != nil {
		return []model.Report{}
	}
	defer rows.Close()
	out := []model.Report{}
	for rows.Next() {
		var rep model.Report
		if err := rows.Scan(&rep.ID, &rep.RecipeSlug, &rep.RecipeTitle.EN, &rep.RecipeTitle.HI, &rep.ReporterID, &rep.ReporterName, &rep.Reason, &rep.Details, &rep.Status, &rep.CreatedAt); err == nil {
			out = append(out, rep)
		}
	}
	return out
}

func (s *PostgresStore) ResolveReport(id, action string) (model.Report, error) {
	ctx, cancel := s.bg()
	defer cancel()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.Report{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var rep model.Report
	var recipeID string
	if err := tx.QueryRow(ctx, `
		SELECT id, recipe_id::text, recipe_slug, recipe_title_en, recipe_title_hi, reporter_ref, reporter_name, reason, COALESCE(details, ''), status, created_at
		FROM reports WHERE id = $1 FOR UPDATE
	`, id).Scan(&rep.ID, &recipeID, &rep.RecipeSlug, &rep.RecipeTitle.EN, &rep.RecipeTitle.HI, &rep.ReporterID, &rep.ReporterName, &rep.Reason, &rep.Details, &rep.Status, &rep.CreatedAt); err != nil {
		return model.Report{}, ErrNotFound
	}
	switch action {
	case "dismiss", "dismissed":
		rep.Status = "dismissed"
		_, _ = tx.Exec(ctx, `UPDATE reports SET status = 'dismissed' WHERE id = $1`, id)
		var openCount, actionedCount int
		_ = tx.QueryRow(ctx, `SELECT count(DISTINCT reporter_ref) FROM reports WHERE recipe_id = $1 AND status = 'open'`, recipeID).Scan(&openCount)
		_ = tx.QueryRow(ctx, `SELECT count(*) FROM reports WHERE recipe_id = $1 AND status = 'actioned'`, recipeID).Scan(&actionedCount)
		hide := actionedCount > 0 || openCount >= 3
		_, _ = tx.Exec(ctx, `UPDATE recipes SET report_count = $2, is_hidden = $3, updated_at = now() WHERE id = $1`, recipeID, openCount, hide)
	case "hide", "actioned":
		rep.Status = "actioned"
		_, _ = tx.Exec(ctx, `UPDATE reports SET status = 'actioned' WHERE id = $1`, id)
		_, _ = tx.Exec(ctx, `UPDATE recipes SET is_hidden = TRUE, updated_at = now() WHERE id = $1`, recipeID)
	default:
		return model.Report{}, fmt.Errorf("invalid report action %q", action)
	}
	if err := tx.Commit(ctx); err != nil {
		return model.Report{}, err
	}
	return rep, nil
}

func normalizeImportJob(job *model.ImportJob) {
	if job.Flags == nil {
		job.Flags = []model.ImportFlag{}
	}
	if job.SafetyWarnings == nil {
		job.SafetyWarnings = []model.SafetyWarning{}
	}
	if job.Duplicates == nil {
		job.Duplicates = []model.DuplicateMatch{}
	}
	if job.Diet != nil && job.Diet.Allergens == nil {
		job.Diet.Allergens = []string{}
	}
	if job.Recipe != nil {
		if job.Recipe.Meal == nil {
			job.Recipe.Meal = []string{}
		}
		if job.Recipe.Tags == nil {
			job.Recipe.Tags = []string{}
		}
		if job.Recipe.Keywords == nil {
			job.Recipe.Keywords = []string{}
		}
		if job.Recipe.Utensils == nil {
			job.Recipe.Utensils = []model.T{}
		}
		if job.Recipe.BeforeYouStart == nil {
			job.Recipe.BeforeYouStart = []model.T{}
		}
		if job.Recipe.Groups == nil {
			job.Recipe.Groups = []model.IngredientGroup{}
		}
		if job.Recipe.Steps == nil {
			job.Recipe.Steps = []model.Step{}
		}
	}
}

func (s *PostgresStore) SaveImportJob(job model.ImportJob) {
	normalizeImportJob(&job)
	s.importMu.Lock()
	s.importCache[job.ID] = job
	s.importMu.Unlock()

	ctx, cancel := s.bg()
	defer cancel()
	outRaw, _ := json.Marshal(job.Recipe)
	nutRaw, _ := json.Marshal(job.Nutrition)
	dietRaw, _ := json.Marshal(job.Diet)
	flagRaw, _ := json.Marshal(nonNil(job.Flags))
	warnRaw, _ := json.Marshal(nonNil(job.SafetyWarnings))
	dupRaw, _ := json.Marshal(nonNil(job.Duplicates))
	if _, err := s.pool.Exec(ctx, `
		INSERT INTO imports (id, user_ref, source_type, stage, stage_message_en, stage_message_hi, ai_output, nutrition_json, diet_json, flags, safety_warnings, duplicates, model_used, cost_usd, note, error_text, created_at, completed_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, $12::jsonb, $13, $14, $15, $16, $17, $18)
		ON CONFLICT (id) DO UPDATE SET
			user_ref = COALESCE(NULLIF(EXCLUDED.user_ref, ''), imports.user_ref),
			stage = EXCLUDED.stage,
			stage_message_en = EXCLUDED.stage_message_en,
			stage_message_hi = EXCLUDED.stage_message_hi,
			ai_output = EXCLUDED.ai_output,
			nutrition_json = EXCLUDED.nutrition_json,
			diet_json = EXCLUDED.diet_json,
			flags = EXCLUDED.flags,
			safety_warnings = EXCLUDED.safety_warnings,
			duplicates = EXCLUDED.duplicates,
			model_used = EXCLUDED.model_used,
			cost_usd = EXCLUDED.cost_usd,
			note = EXCLUDED.note,
			error_text = EXCLUDED.error_text,
			completed_at = EXCLUDED.completed_at
	`, job.ID, job.UserID, job.SourceType, job.Stage, job.StageMessage.EN, job.StageMessage.HI,
		nullableJSON(outRaw), nullableJSON(nutRaw), nullableJSON(dietRaw),
		string(flagRaw), string(warnRaw), string(dupRaw),
		job.ModelUsed, job.CostUSD, job.Note, job.Error, job.CreatedAt, job.CompletedAt); err != nil {
		log.Printf("postgres SaveImportJob(%s) error: %v", job.ID, err)
	}
}

func (s *PostgresStore) GetImportJob(id string) (model.ImportJob, bool) {
	s.importMu.RLock()
	if cached, ok := s.importCache[id]; ok {
		s.importMu.RUnlock()
		return cached, true
	}
	s.importMu.RUnlock()

	ctx, cancel := s.bg()
	defer cancel()
	var job model.ImportJob
	var outRaw, nutRaw, dietRaw, flagRaw, warnRaw, dupRaw []byte
	err := s.pool.QueryRow(ctx, `
		SELECT id, COALESCE(user_ref, ''), source_type, stage, stage_message_en, stage_message_hi,
		       ai_output, nutrition_json, diet_json, flags, safety_warnings, duplicates,
		       COALESCE(model_used, ''), cost_usd::double precision, COALESCE(note, ''), COALESCE(error_text, ''),
		       created_at, completed_at
		FROM imports WHERE id = $1
	`, id).Scan(
		&job.ID, &job.UserID, &job.SourceType, &job.Stage, &job.StageMessage.EN, &job.StageMessage.HI,
		&outRaw, &nutRaw, &dietRaw, &flagRaw, &warnRaw, &dupRaw,
		&job.ModelUsed, &job.CostUSD, &job.Note, &job.Error, &job.CreatedAt, &job.CompletedAt,
	)
	if err != nil {
		if !errors.Is(err, pgx.ErrNoRows) {
			log.Printf("postgres GetImportJob(%s) error: %v", id, err)
		}
		return model.ImportJob{}, false
	}
	if len(outRaw) > 0 && string(outRaw) != "null" {
		var r model.Recipe
		if json.Unmarshal(outRaw, &r) == nil {
			job.Recipe = &r
		}
	}
	if len(nutRaw) > 0 && string(nutRaw) != "null" {
		var n model.NutritionSummary
		if json.Unmarshal(nutRaw, &n) == nil {
			job.Nutrition = &n
		}
	}
	if len(dietRaw) > 0 && string(dietRaw) != "null" {
		var d model.DietInfo
		if json.Unmarshal(dietRaw, &d) == nil {
			job.Diet = &d
		}
	}
	_ = json.Unmarshal(flagRaw, &job.Flags)
	_ = json.Unmarshal(warnRaw, &job.SafetyWarnings)
	_ = json.Unmarshal(dupRaw, &job.Duplicates)
	normalizeImportJob(&job)

	s.importMu.Lock()
	s.importCache[job.ID] = job
	s.importMu.Unlock()
	return job, true
}

func (s *PostgresStore) CacheURL(url, jobID string) {
	ctx, cancel := s.bg()
	defer cancel()
	_, _ = s.pool.Exec(ctx, `UPDATE imports SET source_url = $2 WHERE id = $1`, jobID, url)
}

func (s *PostgresStore) LookupCachedURL(url string) (model.ImportJob, bool) {
	ctx, cancel := s.bg()
	defer cancel()
	var id string
	if err := s.pool.QueryRow(ctx, `SELECT id FROM imports WHERE source_url = $1 AND stage = 'done' ORDER BY completed_at DESC LIMIT 1`, url).Scan(&id); err != nil {
		return model.ImportJob{}, false
	}
	return s.GetImportJob(id)
}

func strVal(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

func nonNilSlice(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}

func nonNil[T any](s []T) []T {
	if s == nil {
		return []T{}
	}
	return s
}

func nullableJSON(b []byte) *string {
	if len(b) == 0 || string(b) == "null" {
		return nil
	}
	s := string(b)
	return &s
}

func zipBilingual(en, hi []string) []model.T {
	n := len(en)
	if len(hi) > n {
		n = len(hi)
	}
	out := make([]model.T, 0, n)
	for i := 0; i < n; i++ {
		var t model.T
		if i < len(en) {
			t.EN = en[i]
		}
		if i < len(hi) {
			t.HI = hi[i]
		}
		out = append(out, t)
	}
	return out
}

func splitBilingual(list []model.T) ([]string, []string) {
	en := make([]string, len(list))
	hi := make([]string, len(list))
	for i, item := range list {
		en[i] = item.EN
		hi[i] = item.HI
	}
	return en, hi
}

func max1(v int) int {
	if v < 1 {
		return 1
	}
	return v
}

func clampDiff(d int) int {
	if d < 1 {
		return 1
	}
	if d > 3 {
		return 3
	}
	return d
}

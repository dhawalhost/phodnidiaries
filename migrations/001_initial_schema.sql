-- Phodni Diaries: Initial Postgres Schema (Supabase, Mumbai region)
-- Covers all 16 core tables from the product spec with DPDP Act 2023 considerations.

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- 1. Users (non-sensitive profile; contact info separated below for DPDP access limits)
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    display_name TEXT NOT NULL,
    preferred_lang TEXT NOT NULL DEFAULT 'en' CHECK (preferred_lang IN ('en', 'hi')),
    diet_pref TEXT CHECK (diet_pref IN ('veg', 'egg', 'nonveg', 'jain', 'no_onion_garlic', 'vegan')),
    allergies TEXT[] NOT NULL DEFAULT '{}',
    contributor_level TEXT NOT NULL DEFAULT 'new' CHECK (contributor_level IN ('new', 'contributor', 'trusted', 'moderator')),
    consent_analytics BOOLEAN NOT NULL DEFAULT FALSE,
    consent_personalized_ads BOOLEAN NOT NULL DEFAULT FALSE,
    consent_updated_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);

-- Separate restricted table for PII (phone/email) under DPDP data minimization rules.
CREATE TABLE user_contacts (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    email TEXT UNIQUE,
    phone_e164 TEXT UNIQUE,
    verified_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Ingredients master list (single source of truth for nutrition, diet flags, allergens)
CREATE TABLE ingredients_master (
    id TEXT PRIMARY KEY,
    name_en TEXT NOT NULL,
    name_hi TEXT NOT NULL,
    food_group TEXT NOT NULL CHECK (food_group IN ('grain', 'pulse', 'veg', 'dairy', 'protein', 'spice', 'fat', 'nut', 'other')),
    source_table TEXT NOT NULL CHECK (source_table IN ('IFCT 2017', 'USDA FDC', 'Estimate')),
    source_ref_id TEXT,
    kcal NUMERIC(8,2) NOT NULL DEFAULT 0,
    protein_g NUMERIC(8,2) NOT NULL DEFAULT 0,
    carbs_g NUMERIC(8,2) NOT NULL DEFAULT 0,
    fat_g NUMERIC(8,2) NOT NULL DEFAULT 0,
    sat_fat_g NUMERIC(8,2) NOT NULL DEFAULT 0,
    fibre_g NUMERIC(8,2) NOT NULL DEFAULT 0,
    sugar_g NUMERIC(8,2) NOT NULL DEFAULT 0,
    sodium_mg NUMERIC(8,2) NOT NULL DEFAULT 0,
    iron_mg NUMERIC(8,2) NOT NULL DEFAULT 0,
    calcium_mg NUMERIC(8,2) NOT NULL DEFAULT 0,
    vit_c_mg NUMERIC(8,2) NOT NULL DEFAULT 0,
    diet_flags TEXT[] NOT NULL DEFAULT '{}',
    allergens TEXT[] NOT NULL DEFAULT '{}',
    density_g_per_ml NUMERIC(6,3),
    edible_yield_factor NUMERIC(4,3) NOT NULL DEFAULT 1.000,
    oil_absorption_factor NUMERIC(4,3),
    piece_name_en TEXT,
    piece_name_hi TEXT,
    is_pantry BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Ingredient aliases (English, Hindi, Hinglish, regional names)
CREATE TABLE ingredient_aliases (
    id BIGSERIAL PRIMARY KEY,
    ingredient_id TEXT NOT NULL REFERENCES ingredients_master(id) ON DELETE CASCADE,
    alias TEXT NOT NULL,
    normalised_alias TEXT NOT NULL,
    lang TEXT CHECK (lang IN ('en', 'hi', 'hinglish', 'regional')),
    UNIQUE (ingredient_id, normalised_alias)
);
CREATE INDEX idx_ingredient_aliases_trgm ON ingredient_aliases USING gin (normalised_alias gin_trgm_ops);

-- 4. Measures (published definitions for katori, cup, spoon, and piece weights)
CREATE TABLE measures (
    id BIGSERIAL PRIMARY KEY,
    ingredient_id TEXT REFERENCES ingredients_master(id) ON DELETE CASCADE,
    unit TEXT NOT NULL CHECK (unit IN ('g', 'ml', 'tsp', 'tbsp', 'cup', 'katori', 'pinch', 'piece', 'clove', 'inch', 'leaves')),
    ml_volume NUMERIC(8,2),
    grams_per_unit NUMERIC(8,2),
    note_en TEXT,
    note_hi TEXT,
    UNIQUE (ingredient_id, unit)
);

-- 5. Recipes
CREATE TABLE recipes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT NOT NULL UNIQUE,
    owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
    author_display_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'in_review' CHECK (status IN ('draft', 'in_review', 'published', 'needs_changes', 'rejected')),
    current_version INT NOT NULL DEFAULT 1,
    base_servings INT NOT NULL CHECK (base_servings > 0),
    prep_min INT NOT NULL DEFAULT 0,
    cook_min INT NOT NULL DEFAULT 0,
    difficulty SMALLINT NOT NULL CHECK (difficulty BETWEEN 1 AND 3),
    meals TEXT[] NOT NULL DEFAULT '{}',
    region_en TEXT NOT NULL,
    region_hi TEXT NOT NULL,
    tags TEXT[] NOT NULL DEFAULT '{}',
    keywords TEXT[] NOT NULL DEFAULT '{}',
    source_credit_url TEXT,
    source_credit_name TEXT,
    photo_url TEXT,
    art_json JSONB,
    rating_avg NUMERIC(3,2) NOT NULL DEFAULT 0,
    rating_count INT NOT NULL DEFAULT 0,
    is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
    report_count INT NOT NULL DEFAULT 0,
    sponsored_by TEXT,
    search_tsv TSVECTOR,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_recipes_status_hidden ON recipes (status, is_hidden);
CREATE INDEX idx_recipes_search_tsv ON recipes USING gin (search_tsv);

-- 6. Recipe versions (full snapshot for version history & rollback)
CREATE TABLE recipe_versions (
    id BIGSERIAL PRIMARY KEY,
    recipe_id UUID NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    version INT NOT NULL,
    snapshot JSONB NOT NULL,
    change_summary TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (recipe_id, version)
);

-- 7. Recipe translations (separate bilingual copy & review state)
CREATE TABLE recipe_translations (
    id BIGSERIAL PRIMARY KEY,
    recipe_id UUID NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    lang TEXT NOT NULL CHECK (lang IN ('en', 'hi')),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    utensils JSONB NOT NULL DEFAULT '[]',
    before_you_start JSONB NOT NULL DEFAULT '[]',
    auto_translated BOOLEAN NOT NULL DEFAULT FALSE,
    reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    UNIQUE (recipe_id, lang)
);
CREATE INDEX idx_recipe_translations_title_trgm ON recipe_translations USING gin (title gin_trgm_ops);

-- 8. Recipe ingredients (grams drive scaling and nutrition)
CREATE TABLE recipe_ingredients (
    id BIGSERIAL PRIMARY KEY,
    recipe_id UUID NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    group_order INT NOT NULL DEFAULT 0,
    group_name_en TEXT NOT NULL,
    group_name_hi TEXT NOT NULL,
    item_order INT NOT NULL DEFAULT 0,
    ingredient_id TEXT REFERENCES ingredients_master(id),
    raw_name TEXT,
    qty NUMERIC(10,3) NOT NULL,
    unit TEXT NOT NULL,
    grams NUMERIC(10,2),
    note_en TEXT,
    note_hi TEXT,
    sub_en TEXT,
    sub_hi TEXT,
    is_to_taste BOOLEAN NOT NULL DEFAULT FALSE,
    is_optional BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_recipe_ingredients_recipe ON recipe_ingredients (recipe_id);

-- 9. Steps (one row per cook-mode screen)
CREATE TABLE steps (
    id BIGSERIAL PRIMARY KEY,
    recipe_id UUID NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    step_order INT NOT NULL,
    text_en TEXT NOT NULL,
    text_hi TEXT NOT NULL,
    uses_ingredients TEXT[] NOT NULL DEFAULT '{}',
    timer_sec INT,
    whistles INT,
    look_en TEXT,
    look_hi TEXT,
    fixes JSONB NOT NULL DEFAULT '[]',
    glossary_terms TEXT[] NOT NULL DEFAULT '{}',
    safety_en TEXT,
    safety_hi TEXT,
    UNIQUE (recipe_id, step_order)
);

-- 10. Glossary terms
CREATE TABLE glossary_terms (
    id TEXT PRIMARY KEY,
    word_en TEXT NOT NULL,
    word_hi TEXT NOT NULL,
    meaning_en TEXT NOT NULL,
    meaning_hi TEXT NOT NULL
);

-- 11. AI imports (audit trail & cost tracking; no PII in prompts)
CREATE TABLE imports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    source_type TEXT NOT NULL CHECK (source_type IN ('text', 'photo', 'website', 'video')),
    source_hash TEXT,
    raw_input TEXT,
    stage TEXT NOT NULL DEFAULT 'reading',
    ai_output JSONB,
    flags JSONB NOT NULL DEFAULT '[]',
    safety_warnings JSONB NOT NULL DEFAULT '[]',
    duplicates JSONB NOT NULL DEFAULT '[]',
    model_used TEXT,
    cost_usd NUMERIC(10,6) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ
);
CREATE INDEX idx_imports_source_hash ON imports (source_hash);

-- 12. Suggested edits (owner approval with 14-day moderator fallback)
CREATE TABLE edit_suggestions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipe_id UUID NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    proposer_id UUID REFERENCES users(id) ON DELETE SET NULL,
    reason TEXT NOT NULL,
    before_snapshot JSONB NOT NULL,
    after_snapshot JSONB NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'escalated')),
    deadline_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '14 days'),
    resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    resolution_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at TIMESTAMPTZ
);
CREATE INDEX idx_edit_suggestions_status_deadline ON edit_suggestions (status, deadline_at);

-- 13. Ratings, tips, and questions
CREATE TABLE ratings (
    id BIGSERIAL PRIMARY KEY,
    recipe_id UUID NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    stars SMALLINT NOT NULL CHECK (stars BETWEEN 1 AND 5),
    note TEXT,
    photo_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (recipe_id, user_id)
);

CREATE TABLE tips (
    id BIGSERIAL PRIMARY KEY,
    recipe_id UUID NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    body TEXT NOT NULL,
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE questions (
    id BIGSERIAL PRIMARY KEY,
    recipe_id UUID NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    question TEXT NOT NULL,
    answer TEXT,
    answered_by UUID REFERENCES users(id) ON DELETE SET NULL,
    is_owner_answer BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    answered_at TIMESTAMPTZ
);

-- 14. Reports (3 distinct users hide a recipe pending moderator review)
CREATE TABLE reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipe_id UUID NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    reporter_id UUID REFERENCES users(id) ON DELETE SET NULL,
    reason TEXT NOT NULL CHECK (reason IN ('unsafe', 'wrong_nutrition', 'copied', 'offensive', 'spam')),
    details TEXT,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'dismissed', 'actioned')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (recipe_id, reporter_id)
);

-- 15. Saved recipes & shopping items
CREATE TABLE saved_recipes (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipe_id UUID NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, recipe_id)
);

CREATE TABLE shopping_items (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ingredient_id TEXT REFERENCES ingredients_master(id),
    label TEXT NOT NULL,
    food_group TEXT NOT NULL DEFAULT 'other',
    recipe_slug TEXT,
    checked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 16. Sponsors & ad slots (ASCI disclosures enforced in code)
CREATE TABLE sponsors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    brand_name TEXT NOT NULL,
    campaign_label TEXT NOT NULL,
    target_url TEXT NOT NULL,
    recipe_id UUID REFERENCES recipes(id) ON DELETE SET NULL,
    active_from TIMESTAMPTZ NOT NULL,
    active_until TIMESTAMPTZ,
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE ad_slots (
    id TEXT PRIMARY KEY,
    placement TEXT NOT NULL CHECK (placement IN ('feed', 'recipe_after_ingredients', 'recipe_before_community')),
    provider TEXT NOT NULL,
    unit_code TEXT,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

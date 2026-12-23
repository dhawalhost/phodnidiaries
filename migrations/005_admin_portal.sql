-- Phodni Diaries: Super Admin Portal (Settings, Policies, Ads/Sponsors, Audit Logs)
-- Idempotent DDL; keeps private configuration and audit logs server-only via RLS.

-- 1. Extend sponsors table with creative copy & placement targeting for direct sponsors
ALTER TABLE sponsors ADD COLUMN IF NOT EXISTS tagline_en TEXT NOT NULL DEFAULT '';
ALTER TABLE sponsors ADD COLUMN IF NOT EXISTS tagline_hi TEXT NOT NULL DEFAULT '';
ALTER TABLE sponsors ADD COLUMN IF NOT EXISTS cta_en TEXT NOT NULL DEFAULT 'Learn more';
ALTER TABLE sponsors ADD COLUMN IF NOT EXISTS cta_hi TEXT NOT NULL DEFAULT 'अधिक जानें';
ALTER TABLE sponsors ADD COLUMN IF NOT EXISTS placement TEXT NOT NULL DEFAULT 'feed';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'sponsors_placement_check'
    ) THEN
        ALTER TABLE sponsors
            ADD CONSTRAINT sponsors_placement_check
            CHECK (placement IN ('feed', 'recipe_after_ingredients', 'recipe_before_community'));
    END IF;
END $$;

-- 2. Application settings store (AI, Ads, Site configuration)
CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Bilingual editable policy documents (Privacy, Terms, Guidelines)
CREATE TABLE IF NOT EXISTS policy_documents (
    kind TEXT PRIMARY KEY CHECK (kind IN ('privacy', 'terms', 'guidelines')),
    eyebrow_en TEXT NOT NULL,
    eyebrow_hi TEXT NOT NULL,
    title_en TEXT NOT NULL,
    title_hi TEXT NOT NULL,
    sections_en JSONB NOT NULL DEFAULT '[]',
    sections_hi JSONB NOT NULL DEFAULT '[]',
    version INT NOT NULL DEFAULT 1,
    updated_by_name TEXT NOT NULL DEFAULT 'System',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Admin audit trail
CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id BIGSERIAL PRIMARY KEY,
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    actor_name TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created_at ON admin_audit_logs (created_at DESC);

-- 5. Seed the 3 default ad slot placements
INSERT INTO ad_slots (id, placement, provider, unit_code, enabled) VALUES
    ('slot-feed', 'feed', 'none', '', FALSE),
    ('slot-recipe-ingredients', 'recipe_after_ingredients', 'none', '', FALSE),
    ('slot-recipe-community', 'recipe_before_community', 'none', '', FALSE)
ON CONFLICT (id) DO NOTHING;

-- 6. Row Level Security (RLS)
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE policy_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- Policy documents are intentionally readable by the public.
-- app_settings and admin_audit_logs have zero anon/public policies (server-only).
DROP POLICY IF EXISTS public_read_policies ON policy_documents;
CREATE POLICY public_read_policies ON policy_documents FOR SELECT USING (true);

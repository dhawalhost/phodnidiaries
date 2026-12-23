-- Phodni Diaries: Authentication, Sessions, DPDP Compliance Fields & RLS Policies
-- Idempotent migration separating credentials & sessions from public tables.

ALTER TABLE users ADD COLUMN IF NOT EXISTS age_confirmed_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS user_credentials (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    password_hash TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    user_agent TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON user_sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires_at ON user_sessions (expires_at);
CREATE INDEX IF NOT EXISTS idx_imports_user_ref_created_at ON imports (user_ref, created_at);

-- Lock down credentials & sessions completely (server-only via Go backend role)
ALTER TABLE user_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_sessions ENABLE ROW LEVEL SECURITY;

-- Ensure RLS is enabled on all core tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE saved_recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE shopping_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE recipe_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE edit_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE recipe_versions ENABLE ROW LEVEL SECURITY;

-- Direct Supabase client policies (if ever accessed with Supabase Auth JWT).
-- Only created where Supabase's "authenticated" role and auth.uid() exist, so the same
-- migrations also run on plain PostgreSQL (local Docker, CI, self-hosted).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated')
     AND EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                 WHERE n.nspname = 'auth' AND p.proname = 'uid') THEN
    EXECUTE 'DROP POLICY IF EXISTS users_select_own ON users';
    EXECUTE 'CREATE POLICY users_select_own ON users FOR SELECT TO authenticated
             USING (auth.uid() = id AND deleted_at IS NULL)';
    EXECUTE 'DROP POLICY IF EXISTS users_update_own ON users';
    EXECUTE 'CREATE POLICY users_update_own ON users FOR UPDATE TO authenticated
             USING (auth.uid() = id AND deleted_at IS NULL)
             WITH CHECK (auth.uid() = id AND deleted_at IS NULL)';
    EXECUTE 'DROP POLICY IF EXISTS saved_recipes_own ON saved_recipes';
    EXECUTE 'CREATE POLICY saved_recipes_own ON saved_recipes FOR ALL TO authenticated
             USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)';
    EXECUTE 'DROP POLICY IF EXISTS shopping_items_own ON shopping_items';
    EXECUTE 'CREATE POLICY shopping_items_own ON shopping_items FOR ALL TO authenticated
             USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)';
  END IF;
END
$$;

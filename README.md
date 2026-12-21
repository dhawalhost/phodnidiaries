# Phodni Diaries

A phone-first recipe website — Indian home cooking first — with calculated nutrition per person, instant servings scaling, beginner-friendly cook mode, English and Hindi from launch, and AI recipe import.

Built as a **Go (`net/http` + `pgx/v5`) server**, **PostgreSQL database (Supabase Mumbai `ap-south-1`)**, and **React + TypeScript + Vite PWA** frontend.

## Architecture

- **PostgreSQL (`migrations/`)**: Single source of truth for all recipes, translations, ingredients, aliases, measures, glossary terms, submissions, edit suggestions, ratings, reports, and imports. Zero JSON recipe files at runtime.
  - `migrations/001_initial_schema.sql` — idempotent schema with RLS policies and DPDP Act 2023 PII separation (`user_contacts`).
  - `migrations/002_seed_data.sql` — idempotent starter seed (45 ingredients, aliases, measures, 10 glossary terms, 6 recipes, 1 sample pending edit).
- **Go server (`cmd/phodni`, `internal/...`)**: Serves the API, runs async AI import jobs, computes nutrition/scaling/diet/allergen/safety/duplicate checks, and injects SSR SEO metadata & `schema.org/Recipe` JSON-LD on `/en/recipe/{slug}` and `/hi/recipe/{slug}`.
- **Zero-restart UI updates (`WEB_DIST_DIR`)**:
  - When `WEB_DIST_DIR` is set, Go serves static files and `index.html` directly from disk (`os.DirFS`) with `Cache-Control: no-cache` for HTML/SW and `immutable` for `/assets/*`. Swap the symlink atomically (`make deploy-ui`) and the new UI is live on the next request — **no Go recompile and no restart**.
  - When `WEB_DIST_DIR` is unset, Go falls back to the embedded `go:embed web/dist` bundle.

## Local development

Requirements: **Go 1.25+**, **Node.js 20+**, and **PostgreSQL** (Supabase or local Docker).

```bash
# 1. Configure environment (local Docker Postgres or Supabase Mumbai)
cp .env.example .env
set -a && source .env && set +a

# 2. Optional: start local Postgres 16 (auto-runs migrations/ on first boot)
make db-up

# 3. Build frontend + Go binary
make build

# 4. Run migrations against DATABASE_URL (safe to re-run; idempotent)
make migrate

# 5. Start the server
./bin/phodni
```

## Zero-restart UI deploy

```bash
# Run server pointing at the symlink
WEB_DIST_DIR=/tmp/phodni-ui/current ./bin/phodni

# Later, deploy a new React/Vite build without rebuilding or restarting Go:
make deploy-ui
```

## Testing

```bash
# Vitest frontend unit tests + Go unit/integration tests (including WEB_DIST_DIR hot-swap test)
make test
```

## Important: nutrition values

The nutrient values seeded in `migrations/002_seed_data.sql` are **prototype values** compiled from IFCT 2017 and USDA FoodData Central figures. Before public launch every value must be verified against the official source tables, and commercial use of IFCT 2017 data must be confirmed with ICMR-NIN.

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

Requirements: **Go 1.25+**, **Node.js 20+**, and **PostgreSQL** (Supabase or local Docker). All `make` run/dev/migrate targets automatically load `.env`.

```bash
# 1. Configure environment (local Docker Postgres or Supabase Mumbai)
cp .env.example .env

# 2. Optional: start local Postgres 16 (auto-runs migrations/ on first boot)
make db-up

# 3. Run idempotent migrations against DATABASE_URL
make migrate

# 4. Run locally (pick the workflow you want):
make help          # list all commands
make run-local     # build single binary + enable local AI CLIs (claude/gemini/cursor-agent/agy/grok)
make run-hotswap   # run Go with WEB_DIST_DIR symlink so `make deploy-ui` updates UI with zero restart
make dev           # run Go (:8080) + Vite HMR (:5173) together
```

## Zero-restart UI deploy

```bash
# Terminal 1: start Go server pointing at the symlink
make run-hotswap

# Terminal 2: deploy UI changes without rebuilding or restarting Go
make deploy-ui
```

## Per-user AI Recipe Import (Profile → AI Import Engine)

Every user can pick their own import engine without touching server secrets:

- **Built-in (default)**: Deterministic local parser (or server `ANTHROPIC_API_KEY` / `GEMINI_API_KEY` if set).
- **My API Key (BYOK)**: Supports **Google Gemini**, **Anthropic Claude**, **OpenAI**, **xAI Grok**, or any **OpenAI-compatible** endpoint (OpenRouter, Ollama, proxy). Keys are kept **only in the user's browser `localStorage`**, sent per-import via `X-LLM-*` headers, and never logged or saved in Postgres.
- **My CLI (localhost only)**: Set `ENABLE_LOCAL_CLI=true` when running on your own machine to invoke allowlisted local CLIs on `PATH` (`claude`, `gemini`, `cursor-agent`, `agy`, `grok`). Disabled by default in cloud production.
- **CLI / Chat JSON bridge (works everywhere)**: On the Add screen, tap **CLI / Chat JSON → Copy prompt for my CLI**, run it in any CLI or chat app, and paste the returned JSON back. Go still handles all ingredient matching, nutrition math, food-safety rules, and duplicate checks.

## Admin accounts

Signing up never grants a role. To make yourself super admin, register in the app, then run on the server:

```bash
make promote EMAIL=you@example.com
```

This loads `.env` itself and works while the server is running; your role changes on the next page load. Pass `ROLE=moderator` (or `trusted`, `contributor`, `new`) to set a different role. Without `make`, load `.env` first: `set -a; . ./.env; set +a; ./bin/phodni promote you@example.com super_admin`.

After that, roles can be managed from the admin portal (`/en/admin`).

## Security notes

- **Links people paste are fetched safely.** Recipe links and custom AI base URLs can only reach public internet addresses, never `localhost`, private networks or cloud metadata (`internal/netguard`). For local development with something like Ollama on your machine, set `ALLOW_PRIVATE_URLS=true`; never set it in production.
- **Local CLI mode runs in a sandbox of sorts.** Imported recipe text is untrusted, so CLIs run in an empty temporary folder without server secrets in their environment, and Claude runs with no tools (`--tools "" --strict-mcp-config`). Keep this mode for your own imports on your own machine.
- **Migrations run on plain PostgreSQL and on Supabase.** Supabase-only policies are created only when Supabase's `authenticated` role and `auth.uid()` exist.

## Testing

```bash
# Vitest frontend unit tests + Go unit/integration tests (including WEB_DIST_DIR hot-swap test)
make test
```

## Important: nutrition values

The nutrient values seeded in `migrations/002_seed_data.sql` are **prototype values** compiled from IFCT 2017 and USDA FoodData Central figures. Before public launch every value must be verified against the official source tables, and commercial use of IFCT 2017 data must be confirmed with ICMR-NIN.

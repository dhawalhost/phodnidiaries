# Phodni Diaries

A phone-first recipe website — Indian home cooking first — with calculated nutrition per person, instant servings scaling, beginner-friendly cook mode, English and Hindi from launch, and AI recipe import.

Built as a **single Go executable (`net/http`)** with the **React + TypeScript + Vite** frontend compiled and embedded via `go:embed`.

## Architecture

- **Go server (`cmd/phodni`, `internal/...`)**: Standard-library `net/http` server that serves the embedded React bundle, injects SSR SEO metadata & `schema.org/Recipe` JSON-LD on every `/en/recipe/{slug}` and `/hi/recipe/{slug}` request, exposes the REST API, runs background AI import jobs, and owns all nutrition, scaling, diet, allergen, search, food-safety, and duplicate calculations.
- **React + Vite frontend (`web/`)**: Phone-first UI with warm kitchen tokens, Mukta + Rozha One fonts (full Devanagari support), PWA manifest + service worker for offline saved recipes, and print-friendly recipe view.
- **Seed data (`data/`)**: Embedded JSON master ingredient list (45 ingredients), bilingual glossary (10 terms), and 6 complete seed recipes.
- **Postgres schema (`migrations/001_initial_schema.sql`)**: Ready-to-run MVP schema covering all 16 spec tables with `pg_trgm` / FTS search indexes and DPDP Act 2023 PII separation.

## Prototype features included (all 31)

- **Discovery**: English / Hindi / Hinglish search (`dal`, `daal`, `दाल`) with autocomplete suggestions, "What's in my kitchen?", filter chips + bottom-sheet filters, Home rows (Quick breakfasts, Regional favourites, Trending, New from the community), labelled Ad slots & Sponsored card.
- **Recipe page**: Servings control with dynamic scaling tips, nutrition summary & expandable full panel (% ICMR-NIN daily needs, hidden if >10% unmatched weight), diet & allergen badges, katori/spoon vs grams switch with tappable unit definitions, substitutes, utensils, prep checklist, WhatsApp/native share & print view.
- **Cook mode**: Full-screen (no ads, Wake Lock), large text, step-scaled ingredients, one-tap timers with sound + cross-step timer strip, pressure-cooker whistle counter, "It should look like…" cues, "If this happens…" fixes, safety warnings, tappable glossary terms, and "How did it turn out?" rating.
- **AI recipe import**: Paste text, photo upload, website link (attempts schema.org `Recipe` JSON-LD fetch), and video link (respects Instagram no-scrape rule). Runs asynchronously with progress stages, yellow-highlighted AI guesses, inline editing, live nutrition recalculation, food-safety checks, and duplicate detection.
  - Uses a **smart local deterministic parser** by default (no API key required).
  - Automatically upgrades to a live LLM API when `ANTHROPIC_API_KEY` or `GEMINI_API_KEY` is set in the environment.
- **Community & moderation**: Simulated persona switcher (Guest, Meena — Contributor, Dhawal — Owner & Mod), My submissions tracking, Suggest an edit with side-by-side Before/After diff and 14-day escalation simulation, Report recipe (3 distinct reports auto-hide pending review), and Moderation queue.
- **Saved & Shopping list**: Offline-ready bookmarks and shopping list grouped by ingredient type with affiliate order preview.

## Run it

Requirements: **Go 1.24+** and **Node.js 20+**.

```bash
# Build Vite frontend + single Go binary (bin/phodni)
make build

# Run tests (Vitest + Go unit & integration tests)
make test

# Start the server on http://localhost:8080
./bin/phodni
```

Optional environment variables:

- `PORT` (default `8080`)
- `ANTHROPIC_API_KEY` or `GEMINI_API_KEY` (enables live LLM recipe parsing)
- `DATABASE_URL` (Postgres connection string reserved for MVP adapter)

## Important: nutrition values

The nutrient values in `data/ingredients.json` are **prototype values** compiled from IFCT 2017 and USDA FoodData Central figures. Each entry records its source. Before public launch every value must be verified against the official source tables, and commercial use of IFCT 2017 data must be confirmed with ICMR-NIN.

# Phodni Diaries

Recipes anyone can cook, with nutrition for every serving, in English and Hindi.

This is the **Phase 1 prototype**. It runs entirely without a database: recipes are typed data files, and saved recipes, the shopping list and ratings are kept in the browser. Login, the database and real AI import arrive in later updates (see the roadmap in the product spec).

## What works now

- Home with recipe rows and diet filters (veg, egg, non-veg, Jain, no onion-garlic, quick, beginner, high protein)
- Search in English, Hindi and Hinglish ("dal", "daal" and "दाल" find the same dish)
- "What's in my kitchen?": tick what you have, recipes sorted by fewest missing ingredients
- Recipe page: servings control that rescales every amount, nutrition per person or whole dish with % of daily needs, diet and allergen badges, spoons/cups or grams, substitutes, shopping list, utensils, prep checklist
- Cook mode: one step per screen, scaled ingredients per step, timers with a sound, pressure-cooker whistle counter, "should look like" cues, "if this happens" fixes, safety notes, cooking-term explanations, screen kept awake, rating at the end
- English / हिंदी switch on every page (`/en/...` and `/hi/...`)
- Ad slots in their planned positions (placeholders only; never in cook mode)
- Recipe structured data for Google on every recipe page

## Run it

You need Node.js 20 or newer.

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # unit tests for scaling, nutrition, labels and search
npm run build      # production build
```

## Project layout

```
src/
  app/[lang]/                 pages, one folder per screen (/en and /hi)
    recipe/[slug]/            recipe page
    recipe/[slug]/cook/       cook mode
  components/                 UI pieces (RecipeView, CookMode, SearchView, ...)
  data/
    ingredients.ts            ingredient master list: names, nutrients per 100 g, diet and allergen flags, unit weights
    recipes/                  one file per recipe
    glossary.ts               cooking terms explained in both languages
  lib/
    recipe-math.ts            grams, scaling, nutrition, diet labels, display amounts
    search.ts                 Hinglish/Devanagari search and "What's in my kitchen"
    i18n.ts                   all interface text in English and Hindi
    local-store.ts            browser storage for guests
```

## Adding a recipe by hand

1. Copy a file in `src/data/recipes/`, change the `slug`, and fill in both languages.
2. Every ingredient must exist in `src/data/ingredients.ts`. Add new ones there with nutrients per 100 g and a unit weight or density.
3. Register the recipe in `src/data/recipes/index.ts`.
4. Run `npm test`. The tests check that every amount converts to grams, every step's ingredients exist, both languages are filled in, and calories per serving are plausible.

## Important: nutrition values

The nutrient values in `src/data/ingredients.ts` are **prototype values** compiled from IFCT 2017 and USDA FoodData Central figures. Each entry records its source (`IFCT 2017`, `USDA FDC` or `Estimate`). Before public launch every value must be checked against the source tables, and permission to use IFCT data commercially must be confirmed with ICMR-NIN. The app says this under every nutrition panel.

## Deploying (when you're ready)

1. Create a free account at [vercel.com](https://vercel.com) and choose **Add New → Project**.
2. Import this GitHub repository. Vercel detects Next.js; keep the default settings.
3. Click **Deploy**. Every merge to `main` deploys again automatically.

No environment variables are needed for this prototype. The AI import update will need an API key, added in Vercel under **Settings → Environment Variables**, never in the code.

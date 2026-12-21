import { getIngredient } from "@/data/ingredients";
import type { Recipe } from "@/lib/types";

/**
 * Normalise text so English, Hinglish and Devanagari spellings meet:
 * "daal" -> "dal", "paneer" -> "paner", "jeera" -> "jira".
 */
export function normalise(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // Latin accents
    .replace(/[\u093c\u0901\u0902]/g, "") // Devanagari nukta, chandrabindu, anusvara
    .replace(/aa/g, "a")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/w/g, "v")
    .replace(/(.)\1+/g, "$1") // collapse doubled letters
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function recipeIndex(r: Recipe): string {
  const parts = [r.title.en, r.title.hi, r.region.en, r.region.hi, ...r.keywords, ...r.tags];
  for (const g of r.groups)
    for (const item of g.items) {
      const ing = getIngredient(item.ing);
      parts.push(ing.name.en, ing.name.hi, ...ing.aliases);
    }
  return normalise(parts.join(" "));
}

const cache = new Map<string, string>();

/** Score recipes against a query. Title matches rank above ingredient matches. */
export function searchRecipes(recipes: Recipe[], query: string): Recipe[] {
  const q = normalise(query);
  if (!q) return recipes;
  const words = q.split(" ").filter(Boolean);
  const scored = recipes
    .map((r) => {
      let idx = cache.get(r.slug);
      if (!idx) {
        idx = recipeIndex(r);
        cache.set(r.slug, idx);
      }
      const title = normalise(`${r.title.en} ${r.title.hi} ${r.keywords.join(" ")}`);
      let score = 0;
      for (const w of words) {
        if (title.includes(w)) score += 3;
        else if (idx.includes(w)) score += 1;
        else return { r, score: -1 };
      }
      return { r, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.map((x) => x.r);
}

/** Ingredients that count for "What's in my kitchen" (pantry staples are assumed). */
export function mainIngredients(r: Recipe): string[] {
  const ids = new Set<string>();
  for (const g of r.groups)
    for (const item of g.items) {
      if (item.optional) continue;
      if (getIngredient(item.ing).pantry) continue;
      ids.add(item.ing);
    }
  return [...ids];
}

export function kitchenMatches(recipes: Recipe[], have: string[]) {
  const haveSet = new Set(have);
  return recipes
    .map((r) => {
      const main = mainIngredients(r);
      const missing = main.filter((id) => !haveSet.has(id));
      return { recipe: r, missing };
    })
    .sort((a, b) => a.missing.length - b.missing.length);
}

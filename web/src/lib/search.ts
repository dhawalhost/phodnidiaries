import type { EnrichedRecipe, Ingredient } from "./types";

export function normalise(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u093c\u0901\u0902]/g, "")
    .replace(/aa/g, "a")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/w/g, "v")
    .replace(/(.)\1+/g, "$1")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function searchRecipes(
  recipes: EnrichedRecipe[],
  ingMap: Record<string, Ingredient>,
  query: string,
): EnrichedRecipe[] {
  const q = normalise(query);
  if (!q) return recipes;
  const words = q.split(" ").filter(Boolean);
  return recipes
    .map((r) => {
      const parts = [r.title.en, r.title.hi, r.region.en, r.region.hi, ...r.keywords, ...r.tags];
      for (const g of r.groups) {
        for (const item of g.items) {
          const ing = ingMap[item.ing];
          if (ing) parts.push(ing.name.en, ing.name.hi, ...ing.aliases);
          else if (item.rawName) parts.push(item.rawName);
        }
      }
      const idx = normalise(parts.join(" "));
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
    .sort((a, b) => b.score - a.score)
    .map((x) => x.r);
}

export function mainIngredients(r: EnrichedRecipe, ingMap: Record<string, Ingredient>): string[] {
  const ids = new Set<string>();
  for (const g of r.groups) {
    for (const item of g.items) {
      if (item.optional) continue;
      const ing = ingMap[item.ing];
      if (ing?.pantry) continue;
      if (ing) ids.add(item.ing);
    }
  }
  return [...ids];
}

export function kitchenMatches(
  recipes: EnrichedRecipe[],
  ingMap: Record<string, Ingredient>,
  have: string[],
) {
  const haveSet = new Set(have);
  return recipes
    .map((r) => {
      const main = mainIngredients(r, ingMap);
      const missing = main.filter((id) => !haveSet.has(id));
      return { recipe: r, missing };
    })
    .sort((a, b) => a.missing.length - b.missing.length);
}

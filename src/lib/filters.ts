import { dietOf, isHighProtein, totalMin } from "@/lib/recipe-math";
import type { StringKey } from "@/lib/i18n";
import type { Recipe } from "@/lib/types";

export const FILTERS: { id: string; key: StringKey; test: (r: Recipe) => boolean }[] = [
  { id: "veg", key: "filterVeg", test: (r) => dietOf(r).type === "veg" },
  { id: "egg", key: "filterEgg", test: (r) => dietOf(r).type === "egg" },
  { id: "nonveg", key: "filterNonveg", test: (r) => dietOf(r).type === "nonveg" },
  { id: "jain", key: "filterJain", test: (r) => dietOf(r).jain },
  { id: "no-og", key: "filterNoOG", test: (r) => dietOf(r).noOnionGarlic },
  { id: "quick", key: "filterQuick", test: (r) => totalMin(r) < 30 },
  { id: "beginner", key: "filterBeginner", test: (r) => r.difficulty === 1 },
  { id: "protein", key: "filterProtein", test: (r) => isHighProtein(r) },
];

export function applyFilters(recipes: Recipe[], ids: string[]) {
  const active = FILTERS.filter((f) => ids.includes(f.id));
  return recipes.filter((r) => active.every((f) => f.test(r)));
}

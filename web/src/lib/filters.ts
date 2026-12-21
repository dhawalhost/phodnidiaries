import type { StringKey } from "./i18n";
import { totalMin } from "./recipe-math";
import type { EnrichedRecipe } from "./types";

export const FILTERS: { id: string; key: StringKey; test: (r: EnrichedRecipe) => boolean }[] = [
  { id: "veg", key: "filterVeg", test: (r) => r.diet.type === "veg" },
  { id: "nonveg", key: "filterNonveg", test: (r) => r.diet.type === "nonveg" },
  { id: "egg", key: "filterEgg", test: (r) => r.diet.type === "egg" },
  { id: "jain", key: "filterJain", test: (r) => r.diet.jain },
  { id: "no-og", key: "filterNoOG", test: (r) => r.diet.noOnionGarlic },
  { id: "quick", key: "filterQuick", test: (r) => totalMin(r) < 30 },
  { id: "beginner", key: "filterBeginner", test: (r) => r.difficulty === 1 },
  { id: "protein", key: "filterProtein", test: (r) => r.nutrition.highProtein },
];

export type SheetFilters = {
  maxMin: number;
  difficulty: number;
  region: string;
  maxKcal: number;
  minProtein: number;
};

export const EMPTY_SHEET: SheetFilters = {
  maxMin: 0,
  difficulty: 0,
  region: "",
  maxKcal: 0,
  minProtein: 0,
};

export function applyFilters(recipes: EnrichedRecipe[], ids: string[], sheet: SheetFilters = EMPTY_SHEET) {
  const active = FILTERS.filter((f) => ids.includes(f.id));
  const reg = sheet.region.trim().toLowerCase();
  return recipes.filter((r) => {
    if (!active.every((f) => f.test(r))) return false;
    if (sheet.maxMin > 0 && totalMin(r) > sheet.maxMin) return false;
    if (sheet.difficulty > 0 && r.difficulty > sheet.difficulty) return false;
    if (reg && !`${r.region.en} ${r.region.hi}`.toLowerCase().includes(reg)) return false;
    if (sheet.maxKcal > 0 && r.nutrition.perServing.kcal > sheet.maxKcal) return false;
    if (sheet.minProtein > 0 && r.nutrition.perServing.protein < sheet.minProtein) return false;
    return true;
  });
}

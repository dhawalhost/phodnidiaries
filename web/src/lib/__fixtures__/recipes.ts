import type { DietInfo, EnrichedRecipe, Ingredient, Nutrients, RecipeItem } from "../types";

const n = (kcal: number, protein: number, carbs: number, fat: number): Nutrients => ({
  kcal, protein, carbs, fat, satFat: 0, fibre: 0, sugar: 0, sodium: 0, iron: 0, calcium: 0, vitC: 0,
});

const ing = (id: string, en: string, hi: string, extra: Partial<Ingredient> = {}): Ingredient => ({
  id,
  name: { en, hi },
  aliases: [],
  group: "other",
  per100g: n(0, 0, 0, 0),
  source: "Estimate",
  flags: [],
  allergens: [],
  gramsPer: {},
  ...extra,
});

export const INGREDIENTS: Ingredient[] = [
  ing("toor-dal", "Toor dal (split pigeon peas)", "तूर दाल (अरहर)", {
    aliases: ["arhar", "tuvar"], per100g: n(343, 21.7, 62.8, 1.5), densityGPerMl: 0.83,
  }),
  ing("turmeric", "Turmeric powder", "हल्दी", { aliases: ["haldi"], densityGPerMl: 0.6, pantry: true }),
  ing("salt", "Salt", "नमक", { densityGPerMl: 1.2, pantry: true }),
  ing("oil", "Cooking oil", "तेल", { per100g: n(884, 0, 0, 100), densityGPerMl: 0.92, pantry: true }),
  ing("egg", "Egg", "अंडा", {
    aliases: ["anda", "ande"], per100g: n(143, 12.6, 0.7, 9.5), gramsPer: { piece: 50 }, flags: ["egg"],
  }),
  ing("onion", "Onion", "प्याज़", {
    aliases: ["pyaz", "kanda"], gramsPer: { piece: 110 }, densityGPerMl: 0.6,
    pieceName: { en: "medium onion", hi: "मध्यम प्याज़" },
  }),
  ing("paneer", "Paneer", "पनीर", { aliases: ["panir"], per100g: n(265, 18.3, 1.2, 20.8) }),
];

export const ING_MAP: Record<string, Ingredient> = Object.fromEntries(INGREDIENTS.map((i) => [i.id, i]));

const diet = (type: DietInfo["type"], extra: Partial<DietInfo> = {}): DietInfo => ({
  type, jain: false, noOnionGarlic: true, vegan: false, allergens: [], ...extra,
});

function recipe(
  slug: string,
  title: [string, string],
  items: RecipeItem[],
  opts: { diet: DietInfo; kcal: number; protein: number; prepMin: number; cookMin: number; keywords?: string[]; difficulty?: 1 | 2 | 3; region?: string },
): EnrichedRecipe {
  return {
    slug,
    title: { en: title[0], hi: title[1] },
    description: { en: "", hi: "" },
    region: { en: opts.region ?? "North Indian", hi: "" },
    meal: ["lunch"],
    difficulty: opts.difficulty ?? 1,
    prepMin: opts.prepMin,
    cookMin: opts.cookMin,
    baseServings: 2,
    author: "Test",
    rating: 0,
    ratingCount: 0,
    art: { kind: "bowl", color: "#000", accent: "#000" },
    utensils: [],
    beforeYouStart: [],
    groups: [{ name: { en: "Main", hi: "मुख्य" }, items }],
    steps: [],
    tags: [],
    keywords: opts.keywords ?? [],
    diet: opts.diet,
    nutrition: {
      perServing: n(opts.kcal, opts.protein, 0, 0),
      totals: n(opts.kcal * 2, opts.protein * 2, 0, 0),
      missingWeightPct: 0,
      nutritionPending: false,
      highProtein: opts.protein >= 15,
    },
  } as unknown as EnrichedRecipe;
}

export const DAL = recipe(
  "dal-tadka",
  ["Dal Tadka", "दाल तड़का"],
  [
    { ing: "toor-dal", qty: 1, unit: "cup" },
    { ing: "turmeric", qty: 0.5, unit: "tsp" },
    { ing: "onion", qty: 1, unit: "piece" },
    { ing: "salt", qty: 1, unit: "tsp" },
  ],
  { diet: diet("veg", { noOnionGarlic: false }), kcal: 260, protein: 12, prepMin: 25, cookMin: 30, keywords: ["dal", "daal", "दाल"] },
);

export const OMELETTE = recipe(
  "masala-omelette",
  ["Masala Omelette", "मसाला ऑमलेट"],
  [
    { ing: "egg", qty: 2, unit: "piece" },
    { ing: "onion", qty: 2, unit: "tbsp" },
    { ing: "oil", qty: 1, unit: "tsp" },
  ],
  { diet: diet("egg", { noOnionGarlic: false }), kcal: 200, protein: 13, prepMin: 5, cookMin: 5, keywords: ["omelette"] },
);

export const BHURJI = recipe(
  "paneer-bhurji",
  ["Paneer Bhurji", "पनीर भुर्जी"],
  [
    { ing: "paneer", qty: 200, unit: "g" },
    { ing: "oil", qty: 1, unit: "tbsp" },
  ],
  { diet: diet("veg", { jain: true }), kcal: 366, protein: 20, prepMin: 8, cookMin: 12, region: "Punjabi" },
);

export const RECIPES = [DAL, OMELETTE, BHURJI];

import { getIngredient, ML_PER } from "@/data/ingredients";
import type { Allergen, Ingredient, Lang, Nutrients, Recipe, RecipeItem, Unit } from "@/lib/types";

/* ---------- Grams ---------- */

/** Grams of edible ingredient for an amount in kitchen units. */
export function toGrams(ing: Ingredient, qty: number, unit: Unit): number {
  if (unit === "g") return qty;
  const fixed = ing.gramsPer[unit];
  if (fixed !== undefined) return qty * fixed;
  if (unit === "pinch") return qty * 0.3;
  const density = ing.densityGPerMl;
  if (unit === "ml") return qty * (density ?? 1);
  if (unit === "tsp" || unit === "tbsp" || unit === "cup" || unit === "katori") {
    if (density === undefined) throw new Error(`No density for ${ing.id}`);
    return qty * ML_PER[unit] * density;
  }
  throw new Error(`Can't convert ${unit} for ${ing.id}`);
}

export function itemGrams(item: RecipeItem, factor = 1): number {
  return toGrams(getIngredient(item.ing), item.qty * factor, item.unit);
}

/* ---------- Nutrition ---------- */

export const NUTRIENT_KEYS = [
  "kcal",
  "protein",
  "carbs",
  "fat",
  "satFat",
  "fibre",
  "sugar",
  "sodium",
  "iron",
  "calcium",
  "vitC",
] as const satisfies readonly (keyof Nutrients)[];

const zero = (): Nutrients => ({
  kcal: 0,
  protein: 0,
  carbs: 0,
  fat: 0,
  satFat: 0,
  fibre: 0,
  sugar: 0,
  sodium: 0,
  iron: 0,
  calcium: 0,
  vitC: 0,
});

/** Nutrition for the whole dish at its base servings. Optional items are left out. */
export function recipeTotals(recipe: Recipe): Nutrients {
  const total = zero();
  for (const group of recipe.groups) {
    for (const item of group.items) {
      if (item.optional) continue;
      const ing = getIngredient(item.ing);
      const g = toGrams(ing, item.qty, item.unit);
      for (const k of NUTRIENT_KEYS) total[k] += (ing.per100g[k] * g) / 100;
    }
  }
  return total;
}

export function perServing(recipe: Recipe): Nutrients {
  const t = recipeTotals(recipe);
  const out = zero();
  for (const k of NUTRIENT_KEYS) out[k] = t[k] / recipe.baseServings;
  return out;
}

/** Whole-dish nutrition for a chosen number of servings. */
export function totalsFor(recipe: Recipe, servings: number): Nutrients {
  const p = perServing(recipe);
  const out = zero();
  for (const k of NUTRIENT_KEYS) out[k] = p[k] * servings;
  return out;
}

/**
 * Reference daily values for an adult (prototype).
 * Based on ICMR-NIN 2020 values for a sedentary adult man; to be confirmed
 * against the published tables before launch.
 */
export const DAILY_REF: Nutrients = {
  kcal: 2000,
  protein: 54,
  carbs: 275,
  fat: 60,
  satFat: 20,
  fibre: 30,
  sugar: 50,
  sodium: 2000,
  iron: 19,
  calcium: 1000,
  vitC: 80,
};

/* ---------- Labels ---------- */

export type DietType = "veg" | "egg" | "nonveg";

export function dietOf(recipe: Recipe): {
  type: DietType;
  jain: boolean;
  noOnionGarlic: boolean;
  vegan: boolean;
  allergens: Allergen[];
} {
  const flags = new Set<string>();
  const allergens = new Set<Allergen>();
  for (const g of recipe.groups)
    for (const item of g.items) {
      if (item.optional) continue;
      const ing = getIngredient(item.ing);
      ing.flags.forEach((f) => flags.add(f));
      ing.allergens.forEach((a) => allergens.add(a));
    }
  const type: DietType = flags.has("meat") ? "nonveg" : flags.has("egg") ? "egg" : "veg";
  const noOnionGarlic = !flags.has("onionGarlic");
  return {
    type,
    noOnionGarlic,
    jain: type === "veg" && noOnionGarlic && !flags.has("rootVeg") && !flags.has("honey"),
    vegan: type === "veg" && !flags.has("dairy") && !flags.has("honey"),
    allergens: [...allergens].sort(),
  };
}

/** Our published definition: at least 15 g protein per serving. */
export const HIGH_PROTEIN_G = 15;

export function isHighProtein(recipe: Recipe) {
  return perServing(recipe).protein >= HIGH_PROTEIN_G;
}

export function totalMin(recipe: Recipe) {
  return recipe.prepMin + recipe.cookMin;
}

/* ---------- Display amounts ---------- */

const FRACTIONS: [number, string][] = [
  [0.25, "¼"],
  [0.5, "½"],
  [0.75, "¾"],
];

function roundTo(x: number, step: number) {
  return Math.round(x / step) * step;
}

function fractionText(x: number): string {
  const whole = Math.floor(x + 1e-9);
  const rest = x - whole;
  const frac = FRACTIONS.find(([v]) => Math.abs(v - rest) < 0.01)?.[1] ?? "";
  if (whole === 0 && frac) return frac;
  return `${whole}${frac}`;
}

const UNIT_LABEL: Record<Unit, { en: [string, string]; hi: string }> = {
  g: { en: ["g", "g"], hi: "ग्राम" },
  ml: { en: ["ml", "ml"], hi: "मि.ली." },
  tsp: { en: ["tsp", "tsp"], hi: "छोटा चम्मच" },
  tbsp: { en: ["tbsp", "tbsp"], hi: "बड़ा चम्मच" },
  cup: { en: ["cup", "cups"], hi: "कप" },
  katori: { en: ["katori", "katoris"], hi: "कटोरी" },
  pinch: { en: ["pinch", "pinches"], hi: "चुटकी" },
  piece: { en: ["", ""], hi: "" },
  clove: { en: ["clove", "cloves"], hi: "कली" },
  inch: { en: ["inch", "inch"], hi: "इंच" },
  leaves: { en: ["leaves", "leaves"], hi: "पत्ते" },
};

export type DisplayAmount = { text: string; approx: boolean; grams: number };

/** Kitchen-friendly amount for an item scaled by factor. */
export function displayAmount(item: RecipeItem, factor: number, lang: Lang): DisplayAmount {
  const ing = getIngredient(item.ing);
  const raw = item.qty * factor;
  let shown: number;
  switch (item.unit) {
    case "tsp":
    case "tbsp":
    case "cup":
    case "katori":
    case "inch":
      shown = Math.max(0.25, roundTo(raw, 0.25));
      break;
    case "piece":
      // Onions, tomatoes and potatoes can be halved; eggs and chillies can't.
      shown = ["onion", "tomato", "potato", "capsicum", "carrot"].includes(ing.id)
        ? Math.max(0.5, roundTo(raw, 0.5))
        : Math.max(1, Math.round(raw));
      break;
    case "clove":
    case "pinch":
      shown = Math.max(1, Math.round(raw));
      break;
    case "leaves":
      shown = Math.max(2, roundTo(raw, 2));
      break;
    case "g":
      shown = raw >= 50 ? roundTo(raw, 5) : Math.max(1, Math.round(raw));
      break;
    case "ml":
      shown = raw >= 100 ? roundTo(raw, 10) : Math.max(5, roundTo(raw, 5));
      break;
  }
  const approx = raw > 0 && Math.abs(shown - raw) / raw > 0.15;
  const num = ["g", "ml", "clove", "pinch", "leaves"].includes(item.unit)
    ? String(Math.round(shown))
    : fractionText(shown);

  let text: string;
  if (item.unit === "piece") {
    // The ingredient name follows the amount, so show only the count and size: "1 medium".
    const medium = ing.pieceName?.en.startsWith("medium");
    text = medium ? `${num} ${lang === "en" ? "medium" : "मध्यम"}` : num;
  } else {
    const lbl = UNIT_LABEL[item.unit];
    const unitText = lang === "en" ? lbl.en[shown > 1 ? 1 : 0] : lbl.hi;
    text = `${num} ${unitText}`;
  }
  return { text, approx, grams: toGrams(ing, shown, item.unit) };
}

export function gramsText(grams: number, lang: Lang) {
  const g = grams >= 50 ? roundTo(grams, 5) : grams >= 2 ? Math.round(grams) : Math.round(grams * 10) / 10;
  return lang === "en" ? `${g} g` : `${g} ग्राम`;
}

/** Round a nutrient value for display. */
export function fmtNutrient(key: keyof Nutrients, v: number): string {
  if (key === "kcal") return String(roundTo(v, 5));
  if (key === "sodium" || key === "calcium") return String(Math.round(v));
  return v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);
}

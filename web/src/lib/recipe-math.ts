import type { Ingredient, Lang, Nutrients, Recipe, RecipeItem, Unit } from "./types";

export const DEFAULT_ML_PER: Record<string, number> = {
  tsp: 5,
  tbsp: 15,
  cup: 240,
  katori: 150,
};

export const DEFAULT_DAILY_REF: Nutrients = {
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

export function toGrams(ing: Ingredient, qty: number, unit: Unit, mlPer = DEFAULT_ML_PER): number {
  if (unit === "g") return qty;
  const fixed = ing.gramsPer?.[unit];
  if (fixed !== undefined) return qty * fixed;
  if (unit === "pinch") return qty * 0.3;
  const density = ing.densityGPerMl;
  if (unit === "ml") return qty * (density ?? 1);
  if (unit === "tsp" || unit === "tbsp" || unit === "cup" || unit === "katori") {
    if (density === undefined) return qty * (mlPer[unit] ?? 15);
    return qty * (mlPer[unit] ?? 15) * density;
  }
  return qty * 15;
}

export function calculateRecipeNutrition(
  recipe: Recipe,
  ingMap: Record<string, Ingredient>,
  mlPer = DEFAULT_ML_PER,
): { perServing: Nutrients; totals: Nutrients; missingPct: number; pending: boolean } {
  const totals = zero();
  let matched = 0;
  let unmatched = 0;
  for (const g of recipe.groups) {
    for (const item of g.items) {
      if (item.optional) continue;
      const ing = ingMap[item.ing];
      if (!ing) {
        unmatched += item.unit === "g" ? item.qty : item.qty * (mlPer[item.unit] ?? 30);
        continue;
      }
      const grams = toGrams(ing, item.qty, item.unit, mlPer);
      matched += grams;
      for (const k of NUTRIENT_KEYS) totals[k] += (ing.per100g[k] * grams) / 100;
    }
  }
  const servings = Math.max(1, recipe.baseServings);
  const per = zero();
  for (const k of NUTRIENT_KEYS) per[k] = totals[k] / servings;
  const sum = matched + unmatched;
  const missingPct = sum > 0 ? Math.round((unmatched / sum) * 1000) / 10 : 0;
  return { perServing: per, totals, missingPct, pending: missingPct > 10 };
}

export function totalsFor(perServing: Nutrients, servings: number): Nutrients {
  const out = zero();
  for (const k of NUTRIENT_KEYS) out[k] = perServing[k] * servings;
  return out;
}

export function totalMin(recipe: Recipe): number {
  return recipe.prepMin + recipe.cookMin;
}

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
  piece: { en: ["piece", "pieces"], hi: "पीस" },
  clove: { en: ["clove", "cloves"], hi: "कली" },
  inch: { en: ["inch", "inch"], hi: "इंच" },
  leaves: { en: ["leaves", "leaves"], hi: "पत्ते" },
};

export function displayAmount(
  item: RecipeItem,
  ing: Ingredient | undefined,
  factor: number,
  lang: Lang,
): { text: string; approx: boolean; grams: number } {
  const raw = item.qty * factor;
  let shown = raw;
  switch (item.unit) {
    case "tsp":
    case "tbsp":
    case "cup":
    case "katori":
    case "inch":
      shown = Math.max(0.25, roundTo(raw, 0.25));
      break;
    case "piece":
      shown =
        ing && ["onion", "tomato", "potato", "capsicum", "carrot"].includes(ing.id)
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
    const medium = ing?.pieceName?.en.startsWith("medium");
    text = medium ? `${num} ${lang === "en" ? "medium" : "मध्यम"}` : num;
  } else {
    const lbl = UNIT_LABEL[item.unit] ?? { en: [item.unit, item.unit], hi: item.unit };
    const unitText = lang === "en" ? lbl.en[shown > 1 ? 1 : 0] : lbl.hi;
    text = `${num} ${unitText}`;
  }
  const grams = ing ? toGrams(ing, shown, item.unit) : shown * (DEFAULT_ML_PER[item.unit] ?? 15);
  return { text, approx, grams };
}

export function gramsText(grams: number, lang: Lang): string {
  const g = grams >= 50 ? roundTo(grams, 5) : grams >= 2 ? Math.round(grams) : Math.round(grams * 10) / 10;
  return lang === "en" ? `${g} g` : `${g} ग्राम`;
}

export function fmtNutrient(key: keyof Nutrients, v: number): string {
  if (key === "kcal") return String(roundTo(v, 5));
  if (key === "sodium" || key === "calcium") return String(Math.round(v));
  return v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);
}

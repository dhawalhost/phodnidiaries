export type Lang = "en" | "hi";
export const LANGS: Lang[] = ["en", "hi"];

/** Text in both languages. */
export type T = { en: string; hi: string };

/** Nutrients per 100 g of edible ingredient. */
export type Nutrients = {
  kcal: number;
  protein: number; // g
  carbs: number; // g
  fat: number; // g
  satFat: number; // g
  fibre: number; // g
  sugar: number; // g
  sodium: number; // mg
  iron: number; // mg
  calcium: number; // mg
  vitC: number; // mg
};

export type DietFlag =
  | "meat" // chicken, mutton, fish
  | "egg"
  | "dairy"
  | "honey"
  | "onionGarlic"
  | "rootVeg"; // potato, carrot, ginger... (not Jain)

export type Allergen = "dairy" | "gluten" | "nuts" | "peanuts" | "egg" | "sesame";

export type Unit =
  | "g"
  | "ml"
  | "tsp"
  | "tbsp"
  | "cup"
  | "katori"
  | "pinch"
  | "piece"
  | "clove"
  | "inch"
  | "leaves";

export type Ingredient = {
  id: string;
  name: T;
  /** Other spellings and regional names used for search and AI matching. */
  aliases: string[];
  group: "grain" | "pulse" | "veg" | "dairy" | "protein" | "spice" | "fat" | "nut" | "other";
  per100g: Nutrients;
  /** Where the prototype value comes from. All values must be checked before launch. */
  source: "IFCT 2017" | "USDA FDC" | "Estimate";
  flags: DietFlag[];
  allergens: Allergen[];
  /** Grams for one of each unit. Volume units fall back to density (g per ml). */
  gramsPer: Partial<Record<Unit, number>>;
  densityGPerMl?: number;
  /** Name of one piece in both languages, e.g. "medium onion". */
  pieceName?: T;
  /** Common staples that don't count as "missing" in What's in my kitchen. */
  pantry?: boolean;
};

export type RecipeItem = {
  ing: string;
  qty: number;
  unit: Unit;
  note?: T;
  toTaste?: boolean;
  optional?: boolean;
  sub?: T;
};

export type Step = {
  text: T;
  /**
   * Ingredient ids used in this step (shown scaled in cook mode).
   * Use "id#2" to pick the item from group 2 when an ingredient appears in several groups.
   */
  uses?: string[];
  timerSec?: number;
  whistles?: number;
  look?: T;
  fixes?: T[];
  /** Glossary term ids mentioned in this step. */
  terms?: string[];
  safety?: T;
};

export type Recipe = {
  slug: string;
  title: T;
  description: T;
  region: T;
  meal: ("breakfast" | "lunch" | "dinner" | "snack" | "drink")[];
  difficulty: 1 | 2 | 3;
  prepMin: number;
  cookMin: number;
  baseServings: number;
  author: string;
  rating: number;
  ratingCount: number;
  art: { kind: "bowl" | "plate" | "cup" | "pan"; color: string; accent: string };
  utensils: T[];
  beforeYouStart: T[];
  groups: { name: T; items: RecipeItem[] }[];
  steps: Step[];
  tags: string[];
  /** Extra search words (spelling variants). */
  keywords: string[];
};

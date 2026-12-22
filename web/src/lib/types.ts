export type Lang = "en" | "hi";
export const LANGS: Lang[] = ["en", "hi"];

export type T = { en: string; hi: string };

export type Nutrients = {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  satFat: number;
  fibre: number;
  sugar: number;
  sodium: number;
  iron: number;
  calcium: number;
  vitC: number;
};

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

export type Allergen = "dairy" | "gluten" | "nuts" | "peanuts" | "egg" | "sesame";

export type Ingredient = {
  id: string;
  name: T;
  aliases: string[];
  group: "grain" | "pulse" | "veg" | "dairy" | "protein" | "spice" | "fat" | "nut" | "other";
  per100g: Nutrients;
  source: string;
  flags: string[];
  allergens: Allergen[];
  gramsPer: Partial<Record<Unit, number>>;
  densityGPerMl?: number;
  pieceName?: T;
  pantry?: boolean;
};

export type GlossaryTerm = {
  id: string;
  word: T;
  meaning: T;
};

export type RecipeItem = {
  ing: string;
  rawName?: string;
  qty: number;
  unit: Unit;
  note?: T;
  toTaste?: boolean;
  optional?: boolean;
  sub?: T;
  flagged?: boolean;
};

export type IngredientGroup = {
  name: T;
  items: RecipeItem[];
};

export type Step = {
  text: T;
  uses?: string[];
  timerSec?: number;
  whistles?: number;
  look?: T;
  fixes?: T[];
  terms?: string[];
  safety?: T;
};

export type Recipe = {
  slug: string;
  title: T;
  description: T;
  region: T;
  meal: string[];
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
  groups: IngredientGroup[];
  steps: Step[];
  tags: string[];
  keywords: string[];
  status?: string;
  version?: number;
  autoTranslated?: boolean;
  sourceCredit?: string;
  sponsoredBy?: string;
  hidden?: boolean;
  reportCount?: number;
  createdAt?: string;
  photoDataUrl?: string;
};

export type DietType = "veg" | "egg" | "nonveg";

export type DietInfo = {
  type: DietType;
  jain: boolean;
  noOnionGarlic: boolean;
  vegan: boolean;
  allergens: string[];
};

export type NutritionSummary = {
  perServing: Nutrients;
  totals: Nutrients;
  missingWeightPct: number;
  nutritionPending: boolean;
  highProtein: boolean;
};

export type EnrichedRecipe = Recipe & {
  diet: DietInfo;
  nutrition: NutritionSummary;
};

export type ImportFlag = {
  field: string;
  original: string;
  interpreted: string;
  reason: string;
  severity: "warn" | "info";
};

export type DuplicateMatch = {
  slug: string;
  title: T;
  author: string;
  similarity: number;
};

export type SafetyWarning = {
  code: string;
  message: T;
};

export type ImportJob = {
  id: string;
  sourceType: "text" | "photo" | "website" | "video" | "json";
  stage: "reading" | "structuring" | "nutrition" | "translating" | "done" | "error";
  stageMessage: T;
  recipe?: Recipe;
  nutrition?: NutritionSummary;
  diet?: DietInfo;
  flags: ImportFlag[];
  duplicates: DuplicateMatch[];
  safetyWarnings: SafetyWarning[];
  modelUsed: string;
  costUsd: number;
  note?: string;
  error?: string;
  createdAt: string;
  completedAt?: string;
};

export type Submission = {
  id: string;
  recipe: Recipe;
  authorId: string;
  authorName: string;
  status: "draft" | "in_review" | "published" | "needs_changes" | "rejected";
  reviewNote?: string;
  safetyWarnings: SafetyWarning[];
  duplicates: DuplicateMatch[];
  flags: ImportFlag[];
  createdAt: string;
  updatedAt: string;
};

export type EditSnapshot = {
  title: T;
  baseServings: number;
  groups: IngredientGroup[];
  steps: Step[];
};

export type EditSuggestion = {
  id: string;
  recipeSlug: string;
  recipeTitle: T;
  proposerId: string;
  proposerName: string;
  ownerName: string;
  reason: string;
  before: EditSnapshot;
  after: EditSnapshot;
  status: "pending" | "approved" | "rejected" | "escalated";
  createdAt: string;
  deadlineAt: string;
  resolvedBy?: string;
  resolutionNote?: string;
};

export type ReportItem = {
  id: string;
  recipeSlug: string;
  recipeTitle: T;
  reporterId: string;
  reporterName: string;
  reason: "unsafe" | "wrong_nutrition" | "copied" | "offensive" | "spam";
  details?: string;
  status: "open" | "dismissed" | "actioned";
  createdAt: string;
};

export type RatingEntry = {
  recipeSlug: string;
  userId: string;
  userName: string;
  stars: number;
  note?: string;
  createdAt: string;
};

export type BootstrapPayload = {
  recipes: EnrichedRecipe[];
  ingredients: Ingredient[];
  glossary: GlossaryTerm[];
  mlPer: Record<string, number>;
  dailyRef: Nutrients;
  highProteinG: number;
  llmConfigured: boolean;
  llmProvider?: string;
  localCliEnabled?: boolean;
  availableClis?: string[];
};

export type LLMProviderId = "gemini" | "anthropic" | "openai" | "grok" | "custom";

export type UserAISettings = {
  mode: "default" | "byok" | "cli";
  provider: LLMProviderId;
  apiKey: string;
  model: string;
  baseUrl: string;
  cli: string;
  bridgeUrl?: string;
  bridgeToken?: string;
};

export type ConnectorInfo = {
  id: string;
  name: string;
  plan: string;
  installed: boolean;
  version: string;
  authenticated: boolean;
  authDetail: string;
  supportsWebLogin: boolean;
  supportsLogout: boolean;
  installCmd: string;
  loginCmd: string;
};

export type ConnectorLoginSession = {
  connectorId: string;
  started: boolean;
  acceptsCode?: boolean;
  authUrl?: string;
  deviceCode?: string;
  message: string;
  output?: string;
};

export type SuggestionItem = {
  label: string;
  sub?: string;
  slug?: string;
  kind: "dish" | "ingredient";
};

export type PersonaId = "guest" | "meena" | "dhawal";

export type UserPersona = {
  id: PersonaId;
  name: string;
  level: "guest" | "contributor" | "moderator";
};

export const PERSONAS: Record<PersonaId, UserPersona> = {
  guest: { id: "guest", name: "Guest", level: "guest" },
  meena: { id: "meena", name: "Meena (Contributor)", level: "contributor" },
  dhawal: { id: "dhawal", name: "Dhawal (Owner & Mod)", level: "moderator" },
};

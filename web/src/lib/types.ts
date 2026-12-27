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
  ads?: PublicAdsConfig;
  announcement?: T;
  grievanceEmail?: string;
  registrationOpen?: boolean;
  allowByok?: boolean;
  maintenanceMode?: boolean;
  dailyImportLimit?: number;
};

export type AdPlacement = "feed" | "recipe_after_ingredients" | "recipe_before_community";
export type AdProvider = "none" | "direct" | "adsense" | "gam";
export type PolicyKind = "privacy" | "terms" | "guidelines";

export type AISettingsConfig = {
  dailyImportLimit: number;
  defaultProvider: "auto" | "anthropic" | "gemini" | "deterministic";
  anthropicModel: string;
  geminiModel: string;
  enableLocalCli: boolean;
  allowByok: boolean;
  maintenanceMode: boolean;
};

export type AdsGlobalConfig = {
  enabled: boolean;
  adsensePublisherId: string;
  adsTxtExtra: string;
  amazonAffiliateTag: string;
  blockedCategories: string[];
  maxFeedFrequency: number;
};

export type SiteConfig = {
  grievanceEmail: string;
  supportEmail: string;
  announcementEn: string;
  announcementHi: string;
  registrationOpen: boolean;
  autoPublishThreshold: number;
};

export type AdminSettings = {
  ai: AISettingsConfig;
  ads: AdsGlobalConfig;
  site: SiteConfig;
};

export type AdSlotConfig = {
  id: string;
  placement: AdPlacement;
  provider: AdProvider;
  unitCode: string;
  enabled: boolean;
  updatedAt: string;
};

export type SponsorItem = {
  id: string;
  brandName: string;
  campaignLabel: string;
  tagline: T;
  cta: T;
  targetUrl: string;
  placement: AdPlacement;
  /** Brand category, checked against the blocked categories in Ads settings. */
  category?: string;
  recipeSlug?: string;
  activeFrom: string;
  activeUntil?: string;
  isActive: boolean;
};

export type PublicAdsConfig = {
  enabled: boolean;
  adsensePublisherId?: string;
  amazonAffiliateTag?: string;
  slots: AdSlotConfig[];
  sponsors: SponsorItem[];
  /** At most one feed ad per this many recipe cards. */
  maxFeedFrequency?: number;
};

export type PolicySection = {
  heading: string;
  body: string[];
};

export type PolicyDocument = {
  kind: PolicyKind;
  eyebrow: T;
  title: T;
  sectionsEn: PolicySection[];
  sectionsHi: PolicySection[];
  version: number;
  updatedByName: string;
  updatedAt: string;
};

export type AdminAuditLog = {
  id: number;
  actorId?: string;
  actorName: string;
  action: string;
  target: string;
  details: string;
  createdAt: string;
};

export type AdminOverview = {
  usersTotal: number;
  superAdminsCount?: number;
  moderatorsCount: number;
  recipesPublished: number;
  recipesHidden: number;
  pendingSubmissions: number;
  pendingEdits: number;
  openReports: number;
  importsLast24h: number;
  totalImportCostUsd: number;
  enabledAdSlots: number;
  activeSponsors: number;
  recentAudit: AdminAuditLog[];
};

export type ImportJobSummary = Pick<
  ImportJob,
  "id" | "sourceType" | "stage" | "stageMessage" | "modelUsed" | "costUsd" | "note" | "error" | "createdAt" | "completedAt"
> & {
  userId?: string;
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

export type ContributorLevel = "new" | "contributor" | "trusted" | "moderator" | "super_admin";

export type AuthUser = {
  id: string;
  displayName: string;
  email: string;
  preferredLang: Lang;
  dietPref?: string;
  allergies: string[];
  contributorLevel: ContributorLevel;
  consentAnalytics: boolean;
  consentPersonalizedAds: boolean;
  consentUpdatedAt?: string;
  termsAcceptedAt?: string;
  ageConfirmedAt?: string;
  createdAt: string;
};

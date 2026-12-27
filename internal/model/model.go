package model

import "time"

// Lang represents a supported interface/content language.
type Lang string

const (
	LangEN Lang = "en"
	LangHI Lang = "hi"
)

// T holds bilingual text in English and Hindi.
type T struct {
	EN string `json:"en"`
	HI string `json:"hi"`
}

func (t T) Get(lang Lang) string {
	if lang == LangHI && t.HI != "" {
		return t.HI
	}
	return t.EN
}

// Nutrients holds nutritional values (per 100g, per serving, or total).
type Nutrients struct {
	Kcal    float64 `json:"kcal"`
	Protein float64 `json:"protein"`
	Carbs   float64 `json:"carbs"`
	Fat     float64 `json:"fat"`
	SatFat  float64 `json:"satFat"`
	Fibre   float64 `json:"fibre"`
	Sugar   float64 `json:"sugar"`
	Sodium  float64 `json:"sodium"`
	Iron    float64 `json:"iron"`
	Calcium float64 `json:"calcium"`
	VitC    float64 `json:"vitC"`
}

// Ingredient is a canonical entry from the ingredients master list.
type Ingredient struct {
	ID            string             `json:"id"`
	Name          T                  `json:"name"`
	Aliases       []string           `json:"aliases"`
	Group         string             `json:"group"`
	Per100g       Nutrients          `json:"per100g"`
	Source        string             `json:"source"`
	Flags         []string           `json:"flags"`
	Allergens     []string           `json:"allergens"`
	GramsPer      map[string]float64 `json:"gramsPer"`
	DensityGPerMl *float64           `json:"densityGPerMl,omitempty"`
	PieceName     *T                 `json:"pieceName,omitempty"`
	Pantry        bool               `json:"pantry,omitempty"`
}

// GlossaryTerm explains an Indian cooking term in plain English and Hindi.
type GlossaryTerm struct {
	ID      string `json:"id"`
	Word    T      `json:"word"`
	Meaning T      `json:"meaning"`
}

// RecipeItem represents a single ingredient line inside a stage group.
type RecipeItem struct {
	Ing      string  `json:"ing"`
	RawName  string  `json:"rawName,omitempty"`
	Qty      float64 `json:"qty"`
	Unit     string  `json:"unit"`
	Note     *T      `json:"note,omitempty"`
	ToTaste  bool    `json:"toTaste,omitempty"`
	Optional bool    `json:"optional,omitempty"`
	Sub      *T      `json:"sub,omitempty"`
	Flagged  bool    `json:"flagged,omitempty"`
}

// IngredientGroup groups ingredients by cooking stage.
type IngredientGroup struct {
	Name  T            `json:"name"`
	Items []RecipeItem `json:"items"`
}

// Step represents a single cook-mode screen.
type Step struct {
	Text     T        `json:"text"`
	Uses     []string `json:"uses,omitempty"`
	TimerSec *int     `json:"timerSec,omitempty"`
	Whistles *int     `json:"whistles,omitempty"`
	Look     *T       `json:"look,omitempty"`
	Fixes    []T      `json:"fixes,omitempty"`
	Terms    []string `json:"terms,omitempty"`
	Safety   *T       `json:"safety,omitempty"`
}

// DishArt configures the placeholder dish illustration.
type DishArt struct {
	Kind   string `json:"kind"`
	Color  string `json:"color"`
	Accent string `json:"accent"`
}

// Recipe is the canonical recipe document.
type Recipe struct {
	Slug           string            `json:"slug"`
	Title          T                 `json:"title"`
	Description    T                 `json:"description"`
	Region         T                 `json:"region"`
	Meal           []string          `json:"meal"`
	Difficulty     int               `json:"difficulty"`
	PrepMin        int               `json:"prepMin"`
	CookMin        int               `json:"cookMin"`
	BaseServings   int               `json:"baseServings"`
	Author         string            `json:"author"`
	Rating         float64           `json:"rating"`
	RatingCount    int               `json:"ratingCount"`
	Art            DishArt           `json:"art"`
	Utensils       []T               `json:"utensils"`
	BeforeYouStart []T               `json:"beforeYouStart"`
	Groups         []IngredientGroup `json:"groups"`
	Steps          []Step            `json:"steps"`
	Tags           []string          `json:"tags"`
	Keywords       []string          `json:"keywords"`

	// Lifecycle & community metadata (MVP-ready fields).
	Status         string    `json:"status,omitempty"`
	Version        int       `json:"version,omitempty"`
	AutoTranslated bool      `json:"autoTranslated,omitempty"`
	SourceCredit   string    `json:"sourceCredit,omitempty"`
	SponsoredBy    string    `json:"sponsoredBy,omitempty"`
	Hidden         bool      `json:"hidden,omitempty"`
	ReportCount    int       `json:"reportCount,omitempty"`
	CreatedAt      time.Time `json:"createdAt,omitempty"`
	PhotoDataURL   string    `json:"photoDataUrl,omitempty"`
}

// DietInfo holds computed diet classification and allergens.
type DietInfo struct {
	Type          string   `json:"type"` // veg | egg | nonveg
	Jain          bool     `json:"jain"`
	NoOnionGarlic bool     `json:"noOnionGarlic"`
	Vegan         bool     `json:"vegan"`
	Allergens     []string `json:"allergens"`
}

// NutritionSummary holds Go-calculated nutrition and completeness status.
type NutritionSummary struct {
	PerServing       Nutrients `json:"perServing"`
	Totals           Nutrients `json:"totals"`
	MissingWeightPct float64   `json:"missingWeightPct"`
	NutritionPending bool      `json:"nutritionPending"`
	HighProtein      bool      `json:"highProtein"`
}

// EnrichedRecipe combines a Recipe with computed diet and nutrition metadata.
type EnrichedRecipe struct {
	Recipe
	Diet      DietInfo         `json:"diet"`
	Nutrition NutritionSummary `json:"nutrition"`
}

// ImportFlag highlights a guess or unmatched field for the contributor to check.
type ImportFlag struct {
	Field       string `json:"field"`
	Original    string `json:"original"`
	Interpreted string `json:"interpreted"`
	Reason      string `json:"reason"`
	Severity    string `json:"severity"` // warn | info
}

// DuplicateMatch warns when an imported recipe resembles an existing one.
type DuplicateMatch struct {
	Slug       string  `json:"slug"`
	Title      T       `json:"title"`
	Author     string  `json:"author"`
	Similarity float64 `json:"similarity"`
}

// SafetyWarning flags food-safety rules detected during import or review.
type SafetyWarning struct {
	Code    string `json:"code"`
	Message T      `json:"message"`
}

// User represents an authenticated Phodni Diaries account.
// Contact email lives in the restricted user_contacts table in PostgreSQL (DPDP minimization).
type User struct {
	ID                     string     `json:"id"`
	DisplayName            string     `json:"displayName"`
	Email                  string     `json:"email"`
	PreferredLang          string     `json:"preferredLang"`
	DietPref               string     `json:"dietPref,omitempty"`
	Allergies              []string   `json:"allergies"`
	ContributorLevel       string     `json:"contributorLevel"` // new | contributor | trusted | moderator | super_admin
	ConsentAnalytics       bool       `json:"consentAnalytics"`
	ConsentPersonalizedAds bool       `json:"consentPersonalizedAds"`
	ConsentUpdatedAt       *time.Time `json:"consentUpdatedAt,omitempty"`
	TermsAcceptedAt        *time.Time `json:"termsAcceptedAt,omitempty"`
	AgeConfirmedAt         *time.Time `json:"ageConfirmedAt,omitempty"`
	CreatedAt              time.Time  `json:"createdAt"`
}

// IsSuperAdmin reports whether the user is an explicitly granted internal Super Admin.
func (u User) IsSuperAdmin() bool {
	return u.ContributorLevel == "super_admin"
}

// IsModerator reports whether the user holds community moderation privileges.
func (u User) IsModerator() bool {
	return u.ContributorLevel == "moderator" || u.ContributorLevel == "super_admin"
}

// ImportJob tracks an asynchronous AI import pipeline run.
type ImportJob struct {
	ID             string            `json:"id"`
	UserID         string            `json:"userId,omitempty"`
	SourceType     string            `json:"sourceType"` // text | photo | website | video | json
	Stage          string            `json:"stage"`      // reading | structuring | nutrition | translating | done | error
	StageMessage   T                 `json:"stageMessage"`
	Recipe         *Recipe           `json:"recipe,omitempty"`
	Nutrition      *NutritionSummary `json:"nutrition,omitempty"`
	Diet           *DietInfo         `json:"diet,omitempty"`
	Flags          []ImportFlag      `json:"flags"`
	Duplicates     []DuplicateMatch  `json:"duplicates"`
	SafetyWarnings []SafetyWarning   `json:"safetyWarnings"`
	ModelUsed      string            `json:"modelUsed"`
	CostUSD        float64           `json:"costUsd"`
	Note           string            `json:"note,omitempty"`
	Error          string            `json:"error,omitempty"`
	CreatedAt      time.Time         `json:"createdAt"`
	CompletedAt    *time.Time        `json:"completedAt,omitempty"`
}

// Submission tracks a contributor's submitted recipe through moderation.
type Submission struct {
	ID             string           `json:"id"`
	Recipe         Recipe           `json:"recipe"`
	AuthorID       string           `json:"authorId"`
	AuthorName     string           `json:"authorName"`
	Status         string           `json:"status"` // draft | in_review | published | needs_changes | rejected
	ReviewNote     string           `json:"reviewNote,omitempty"`
	SafetyWarnings []SafetyWarning  `json:"safetyWarnings"`
	Duplicates     []DuplicateMatch `json:"duplicates"`
	Flags          []ImportFlag     `json:"flags"`
	CreatedAt      time.Time        `json:"createdAt"`
	UpdatedAt      time.Time        `json:"updatedAt"`
}

// EditSnapshot stores the editable fields compared before and after a suggested edit.
type EditSnapshot struct {
	Title        T                 `json:"title"`
	BaseServings int               `json:"baseServings"`
	Groups       []IngredientGroup `json:"groups"`
	Steps        []Step            `json:"steps"`
}

// EditSuggestion represents a community-proposed change awaiting owner or moderator decision.
type EditSuggestion struct {
	ID             string       `json:"id"`
	RecipeSlug     string       `json:"recipeSlug"`
	RecipeTitle    T            `json:"recipeTitle"`
	ProposerID     string       `json:"proposerId"`
	ProposerName   string       `json:"proposerName"`
	OwnerName      string       `json:"ownerName"`
	Reason         string       `json:"reason"`
	Before         EditSnapshot `json:"before"`
	After          EditSnapshot `json:"after"`
	Status         string       `json:"status"` // pending | approved | rejected | escalated
	CreatedAt      time.Time    `json:"createdAt"`
	DeadlineAt     time.Time    `json:"deadlineAt"`
	ResolvedBy     string       `json:"resolvedBy,omitempty"`
	ResolutionNote string       `json:"resolutionNote,omitempty"`
}

// Report flags a recipe for moderator review.
type Report struct {
	ID           string    `json:"id"`
	RecipeSlug   string    `json:"recipeSlug"`
	RecipeTitle  T         `json:"recipeTitle"`
	ReporterID   string    `json:"reporterId"`
	ReporterName string    `json:"reporterName"`
	Reason       string    `json:"reason"` // unsafe | wrong_nutrition | copied | offensive | spam
	Details      string    `json:"details,omitempty"`
	Status       string    `json:"status"` // open | dismissed | actioned
	CreatedAt    time.Time `json:"createdAt"`
}

// RatingEntry records a cook-mode rating and optional note.
type RatingEntry struct {
	RecipeSlug string    `json:"recipeSlug"`
	UserID     string    `json:"userId"`
	UserName   string    `json:"userName"`
	Stars      int       `json:"stars"`
	Note       string    `json:"note,omitempty"`
	CreatedAt  time.Time `json:"createdAt"`
}

// BootstrapPayload is returned by /api/bootstrap to hydrate the SPA.
type BootstrapPayload struct {
	Recipes          []EnrichedRecipe   `json:"recipes"`
	Ingredients      []Ingredient       `json:"ingredients"`
	Glossary         []GlossaryTerm     `json:"glossary"`
	MLPer            map[string]float64 `json:"mlPer"`
	DailyRef         Nutrients          `json:"dailyRef"`
	HighProteinG     float64            `json:"highProteinG"`
	LLMConfigured    bool               `json:"llmConfigured"`
	LLMProvider      string             `json:"llmProvider,omitempty"`
	LocalCLIEnabled  bool               `json:"localCliEnabled"`
	AvailableCLIs    []string           `json:"availableClis,omitempty"`
	Ads              PublicAdsConfig    `json:"ads"`
	Announcement     T                  `json:"announcement"`
	GrievanceEmail   string             `json:"grievanceEmail,omitempty"`
	RegistrationOpen bool               `json:"registrationOpen"`
	AllowBYOK        bool               `json:"allowByok"`
	MaintenanceMode  bool               `json:"maintenanceMode"`
	DailyImportLimit int                `json:"dailyImportLimit"`
}

// AISettingsConfig holds runtime-editable AI & importer controls.
type AISettingsConfig struct {
	DailyImportLimit int    `json:"dailyImportLimit"`
	DefaultProvider  string `json:"defaultProvider"` // auto | anthropic | gemini | deterministic
	AnthropicModel   string `json:"anthropicModel"`
	GeminiModel      string `json:"geminiModel"`
	EnableLocalCLI   bool   `json:"enableLocalCli"`
	AllowBYOK        bool   `json:"allowByok"`
	MaintenanceMode  bool   `json:"maintenanceMode"`
}

// AdsGlobalConfig holds global advertising and affiliate settings.
type AdsGlobalConfig struct {
	Enabled            bool     `json:"enabled"`
	AdsensePublisherID string   `json:"adsensePublisherId"`
	AdsTxtExtra        string   `json:"adsTxtExtra"`
	AmazonAffiliateTag string   `json:"amazonAffiliateTag"`
	BlockedCategories  []string `json:"blockedCategories"`
	MaxFeedFrequency   int      `json:"maxFeedFrequency"`
}

// SiteConfig holds general operational & compliance settings.
type SiteConfig struct {
	GrievanceEmail       string `json:"grievanceEmail"`
	SupportEmail         string `json:"supportEmail"`
	AnnouncementEN       string `json:"announcementEn"`
	AnnouncementHI       string `json:"announcementHi"`
	RegistrationOpen     bool   `json:"registrationOpen"`
	AutoPublishThreshold int    `json:"autoPublishThreshold"`
}

// AdminSettings bundles all runtime-editable configuration sections.
type AdminSettings struct {
	AI   AISettingsConfig `json:"ai"`
	Ads  AdsGlobalConfig  `json:"ads"`
	Site SiteConfig       `json:"site"`
}

// AdSlot configures a single permitted advertising placement.
type AdSlot struct {
	ID        string    `json:"id"`
	Placement string    `json:"placement"` // feed | recipe_after_ingredients | recipe_before_community
	Provider  string    `json:"provider"`  // none | direct | adsense | gam
	UnitCode  string    `json:"unitCode"`
	Enabled   bool      `json:"enabled"`
	UpdatedAt time.Time `json:"updatedAt"`
}

// Sponsor represents a direct brand sponsorship or house placement.
type Sponsor struct {
	ID            string `json:"id"`
	BrandName     string `json:"brandName"`
	CampaignLabel string `json:"campaignLabel"`
	Tagline       T      `json:"tagline"`
	CTA           T      `json:"cta"`
	TargetURL     string `json:"targetUrl"`
	Placement     string `json:"placement"` // feed | recipe_after_ingredients | recipe_before_community
	// Category of the brand (e.g. "spices", "kitchen-appliances"), checked against Ads.BlockedCategories.
	Category    string     `json:"category"`
	RecipeSlug  string     `json:"recipeSlug,omitempty"`
	ActiveFrom  time.Time  `json:"activeFrom"`
	ActiveUntil *time.Time `json:"activeUntil,omitempty"`
	IsActive    bool       `json:"isActive"`
}

// PolicySection is one headed block inside a bilingual policy document.
type PolicySection struct {
	Heading string   `json:"heading"`
	Body    []string `json:"body"`
}

// PolicyDocument stores a versioned bilingual legal or community policy.
type PolicyDocument struct {
	Kind          string          `json:"kind"` // privacy | terms | guidelines
	Eyebrow       T               `json:"eyebrow"`
	Title         T               `json:"title"`
	SectionsEN    []PolicySection `json:"sectionsEn"`
	SectionsHI    []PolicySection `json:"sectionsHi"`
	Version       int             `json:"version"`
	UpdatedByName string          `json:"updatedByName"`
	UpdatedAt     time.Time       `json:"updatedAt"`
}

// AdminAuditLog records a privileged administrator action.
type AdminAuditLog struct {
	ID        int64     `json:"id"`
	ActorID   string    `json:"actorId,omitempty"`
	ActorName string    `json:"actorName"`
	Action    string    `json:"action"`
	Target    string    `json:"target"`
	Details   string    `json:"details"`
	CreatedAt time.Time `json:"createdAt"`
}

// PublicAdsConfig is the non-sensitive ad & affiliate config exposed via /api/bootstrap.
type PublicAdsConfig struct {
	Enabled            bool      `json:"enabled"`
	AdsensePublisherID string    `json:"adsensePublisherId,omitempty"`
	AmazonAffiliateTag string    `json:"amazonAffiliateTag,omitempty"`
	Slots              []AdSlot  `json:"slots"`
	Sponsors           []Sponsor `json:"sponsors"`
	// MaxFeedFrequency is the number of recipe cards between feed ads (at most one ad per N cards).
	MaxFeedFrequency int `json:"maxFeedFrequency"`
}

// SuggestionItem is a search autocomplete suggestion.
type SuggestionItem struct {
	Label string `json:"label"`
	Sub   string `json:"sub,omitempty"`
	Slug  string `json:"slug,omitempty"`
	Kind  string `json:"kind"` // dish | ingredient
}

package store

import (
	"time"

	"github.com/dhawalhost/phodnidiaries/internal/model"
)

// Repository abstracts all persistence operations for Phodni Diaries.
// Production and local dev use PostgresStore (backed by PostgreSQL / Supabase);
// unit tests use MemoryStore.
type Repository interface {
	Ingredients() []model.Ingredient
	IngredientMap() map[string]model.Ingredient
	Glossary() []model.GlossaryTerm

	// Auth & DPDP account management
	CreateUser(displayName, email, passwordHash, preferredLang string, consentAnalytics, consentAds bool, superAdminEmails []string) (model.User, error)
	GetUserAuthByEmail(email string) (model.User, string, error)
	CreateSession(userID, tokenHash, userAgent string, expiresAt time.Time) error
	GetSessionUser(tokenHash string) (model.User, bool)
	DeleteSession(tokenHash string) error
	UpdateUser(userID, displayName, preferredLang, dietPref string, consentAnalytics, consentAds *bool) (model.User, error)
	DeleteUserAccount(userID string, keepRecipes bool) error
	PromoteUser(email, level string) (model.User, error)
	CountUserImportsToday(userID string) int

	// Super Admin Portal: users, recipes, settings, ads/sponsors, policies, imports, audit logs
	ListUsers() []model.User
	UpdateUserRole(userID, level string) (model.User, error)
	RevokeUserSessions(userID string) error
	AdminUpdateRecipe(slug string, hidden *bool, sponsoredBy *string) (model.EnrichedRecipe, error)
	AdminDeleteRecipe(slug string) error
	GetSettings() model.AdminSettings
	SaveSettings(cfg model.AdminSettings, actorID string) (model.AdminSettings, error)
	ListAdSlots() []model.AdSlot
	UpsertAdSlot(slot model.AdSlot) (model.AdSlot, error)
	ListSponsors() []model.Sponsor
	CreateSponsor(sp model.Sponsor) (model.Sponsor, error)
	UpdateSponsor(sp model.Sponsor) (model.Sponsor, error)
	DeleteSponsor(id string) error
	ListPolicyDocuments() []model.PolicyDocument
	GetPolicyDocument(kind string) (model.PolicyDocument, bool)
	SavePolicyDocument(doc model.PolicyDocument, actorName string) (model.PolicyDocument, error)
	ListRecentImports(limit int) []model.ImportJob
	RecordAuditLog(actorID, actorName, action, target, details string)
	ListAuditLogs(limit int) []model.AdminAuditLog

	ListPublishedRecipes(includeHidden bool) []model.EnrichedRecipe
	GetRecipe(slug string, includeHidden bool) (model.EnrichedRecipe, bool)

	AddRating(slug, userID, userName string, stars int, note string) (model.EnrichedRecipe, error)
	ListRatings(slug string) []model.RatingEntry

	CreateSubmission(sub model.Submission) model.Submission
	ListSubmissions() []model.Submission
	ModerateSubmission(id, action, note, modName string) (model.Submission, error)

	CreateEditSuggestion(slug, proposerID, proposerName, reason string, after model.EditSnapshot) (model.EditSuggestion, error)
	ListEditSuggestions() []model.EditSuggestion
	SimulateExpireEdit(id string) (model.EditSuggestion, error)
	ResolveEditSuggestion(id, action, resolverName, note string) (model.EditSuggestion, error)

	CreateReport(slug, reporterID, reporterName, reason, details string) (model.Report, bool, error)
	ListReports() []model.Report
	ResolveReport(id, action string) (model.Report, error)

	SaveImportJob(job model.ImportJob)
	GetImportJob(id string) (model.ImportJob, bool)
	CacheURL(url, jobID string)
	LookupCachedURL(url string) (model.ImportJob, bool)

	Close()
}

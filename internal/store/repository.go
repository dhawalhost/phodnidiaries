package store

import "github.com/dhawalhost/phodnidiaries/internal/model"

// Repository abstracts all persistence operations for Phodni Diaries.
// Production and local dev use PostgresStore (backed by PostgreSQL / Supabase);
// unit tests use MemoryStore.
type Repository interface {
	Ingredients() []model.Ingredient
	IngredientMap() map[string]model.Ingredient
	Glossary() []model.GlossaryTerm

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

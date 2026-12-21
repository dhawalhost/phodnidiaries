package importer_test

import (
	"testing"

	"github.com/dhawalhost/phodnidiaries/internal/importer"
	"github.com/dhawalhost/phodnidiaries/internal/store"
	"github.com/dhawalhost/phodnidiaries/internal/testfixtures"
)

func newTestStore() store.Repository {
	return store.NewMemory(testfixtures.Ingredients(), testfixtures.Glossary(), testfixtures.Recipes())
}

func TestDeterministicImportFlagsNutritionSafetyDuplicate(t *testing.T) {
	s := newTestStore()
	p := importer.New(s)
	p.SetStageDelay(0)

	raw := `Dal Tadka Homestyle
Serves 4
Ingredients:
- 1 cup toor dal
- 1 medium onion
- 2 medium tomatoes
- some oil
- salt to taste
- 1 tsp cumin seeds
Steps:
1. Pressure cook dal for 3 whistles.
2. Fry cumin seeds until they splutter.
3. Add onion and cook 4 min.`

	job := p.RunSync(importer.Request{SourceType: "text", RawText: raw, AuthorName: "Meena"})
	if job.Stage != "done" || job.Recipe == nil || job.Nutrition == nil {
		t.Fatalf("expected completed import job, got stage=%s err=%s", job.Stage, job.Error)
	}
	if len(job.Flags) < 2 {
		t.Fatalf("expected yellow flags for 'some oil' and 'salt to taste', got %+v", job.Flags)
	}
	if job.Nutrition.PerServing.Kcal <= 0 {
		t.Fatalf("expected positive computed kcal, got %.1f", job.Nutrition.PerServing.Kcal)
	}
	if len(job.Duplicates) == 0 || job.Duplicates[0].Slug != "dal-tadka" {
		t.Fatalf("expected duplicate match against dal-tadka, got %+v", job.Duplicates)
	}
	if len(job.SafetyWarnings) == 0 {
		t.Fatal("expected pressure cooker safety warning")
	}
}

func TestRajmaAndChickenSafetyWarnings(t *testing.T) {
	s := newTestStore()
	p := importer.New(s)
	p.SetStageDelay(0)

	raw := `Spicy Rajma Chicken
Serves 3
Ingredients:
- 1 cup rajma
- 250 g chicken
- 1 tbsp honey
Steps:
1. Cook rajma and chicken thoroughly.`

	job := p.RunSync(importer.Request{SourceType: "text", RawText: raw})
	codes := make(map[string]bool)
	for _, w := range job.SafetyWarnings {
		codes[w.Code] = true
	}
	for _, want := range []string{"BOIL_RAJMA_HARD", "COOK_POULTRY_THROUGH", "NO_HONEY_INFANTS"} {
		if !codes[want] {
			t.Fatalf("missing safety warning %s, got %+v", want, job.SafetyWarnings)
		}
	}
}

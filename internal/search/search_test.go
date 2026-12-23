package search_test

import (
	"testing"

	"github.com/dhawalhost/phodnidiaries/internal/model"
	"github.com/dhawalhost/phodnidiaries/internal/nutrition"
	"github.com/dhawalhost/phodnidiaries/internal/search"
	"github.com/dhawalhost/phodnidiaries/internal/testfixtures"
)

func loadSearchFixtures() (map[string]model.Ingredient, []model.EnrichedRecipe) {
	ings := testfixtures.Ingredients()
	ingMap := make(map[string]model.Ingredient, len(ings))
	for _, ing := range ings {
		ingMap[ing.ID] = ing
	}
	raw := testfixtures.Recipes()
	recipes := make([]model.EnrichedRecipe, 0, len(raw))
	for _, r := range raw {
		recipes = append(recipes, nutrition.Enrich(r, ingMap))
	}
	return ingMap, recipes
}

func TestSearchHinglishAndDevanagari(t *testing.T) {
	ingMap, recipes := loadSearchFixtures()
	cases := []struct {
		q    string
		want string
	}{
		{"daal", "dal-tadka"},
		{"दाल", "dal-tadka"},
		{"pohe", "kanda-poha"},
		{"panir", "paneer-bhurji"},
	}
	for _, tc := range cases {
		res := search.SearchRecipes(recipes, ingMap, tc.q)
		if len(res) == 0 || res[0].Slug != tc.want {
			t.Fatalf("query %q: expected first %q, got %+v", tc.q, tc.want, res)
		}
	}

	foundEgg := false
	for _, r := range search.SearchRecipes(recipes, ingMap, "anda") {
		if r.Slug == "masala-omelette" {
			foundEgg = true
		}
		// "anda" (egg) must not match inside "kanda" (onion).
		if r.Slug == "dal-tadka" || r.Slug == "kanda-poha" || r.Slug == "jeera-rice" {
			t.Fatalf("'anda' should not match %s", r.Slug)
		}
	}
	if !foundEgg {
		t.Fatal("expected 'anda' to match masala-omelette")
	}
	if res := search.SearchRecipes(recipes, ingMap, "pan"); len(res) == 0 || res[0].Slug != "paneer-bhurji" {
		t.Fatalf("expected typing 'pan' to find paneer-bhurji first, got %+v", res)
	}

	if search.Normalise("Jeera") != search.Normalise("jira") {
		t.Fatal("expected Jeera and jira to normalise identically")
	}
}

func TestKitchenMatches(t *testing.T) {
	ingMap, recipes := loadSearchFixtures()
	have := []string{"egg", "onion", "tomato", "green-chilli", "coriander-leaves"}
	matches := search.KitchenMatches(recipes, ingMap, have)
	if len(matches) == 0 || matches[0].Recipe.Slug != "masala-omelette" || len(matches[0].Missing) != 0 {
		t.Fatalf("expected masala-omelette with 0 missing, got %+v", matches[0])
	}
}

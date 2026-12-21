package search_test

import (
	"encoding/json"
	"io/fs"
	"testing"

	"github.com/dhawalhost/phodnidiaries/data"
	"github.com/dhawalhost/phodnidiaries/internal/model"
	"github.com/dhawalhost/phodnidiaries/internal/nutrition"
	"github.com/dhawalhost/phodnidiaries/internal/search"
)

func loadSearchFixtures(t *testing.T) (map[string]model.Ingredient, []model.EnrichedRecipe) {
	t.Helper()
	var ings []model.Ingredient
	b, _ := data.FS.ReadFile("ingredients.json")
	if err := json.Unmarshal(b, &ings); err != nil {
		t.Fatal(err)
	}
	ingMap := make(map[string]model.Ingredient, len(ings))
	for _, ing := range ings {
		ingMap[ing.ID] = ing
	}
	matches, _ := fs.Glob(data.FS, "recipes/*.json")
	var recipes []model.EnrichedRecipe
	for _, m := range matches {
		rb, _ := data.FS.ReadFile(m)
		var r model.Recipe
		if err := json.Unmarshal(rb, &r); err != nil {
			t.Fatal(err)
		}
		recipes = append(recipes, nutrition.Enrich(r, ingMap))
	}
	return ingMap, recipes
}

func TestSearchHinglishAndDevanagari(t *testing.T) {
	ingMap, recipes := loadSearchFixtures(t)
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
	}
	if !foundEgg {
		t.Fatal("expected 'anda' to match masala-omelette")
	}

	if search.Normalise("Jeera") != search.Normalise("jira") {
		t.Fatal("expected Jeera and jira to normalise identically")
	}
}

func TestKitchenMatches(t *testing.T) {
	ingMap, recipes := loadSearchFixtures(t)
	have := []string{"egg", "onion", "tomato", "green-chilli", "coriander-leaves"}
	matches := search.KitchenMatches(recipes, ingMap, have)
	if len(matches) == 0 || matches[0].Recipe.Slug != "masala-omelette" || len(matches[0].Missing) != 0 {
		t.Fatalf("expected masala-omelette with 0 missing, got %+v", matches[0])
	}
}

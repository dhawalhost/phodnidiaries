package nutrition_test

import (
	"encoding/json"
	"io/fs"
	"math"
	"testing"

	"github.com/dhawalhost/phodnidiaries/data"
	"github.com/dhawalhost/phodnidiaries/internal/model"
	"github.com/dhawalhost/phodnidiaries/internal/nutrition"
)

func loadFixtures(t *testing.T) (map[string]model.Ingredient, []model.Recipe, map[string]bool) {
	t.Helper()
	var ings []model.Ingredient
	b, err := data.FS.ReadFile("ingredients.json")
	if err != nil {
		t.Fatalf("read ingredients.json: %v", err)
	}
	if err := json.Unmarshal(b, &ings); err != nil {
		t.Fatalf("parse ingredients.json: %v", err)
	}
	ingMap := make(map[string]model.Ingredient, len(ings))
	for _, ing := range ings {
		ingMap[ing.ID] = ing
	}

	var glossary []model.GlossaryTerm
	gb, err := data.FS.ReadFile("glossary.json")
	if err != nil {
		t.Fatalf("read glossary.json: %v", err)
	}
	if err := json.Unmarshal(gb, &glossary); err != nil {
		t.Fatalf("parse glossary.json: %v", err)
	}
	glossIDs := make(map[string]bool, len(glossary))
	for _, g := range glossary {
		glossIDs[g.ID] = true
	}

	matches, err := fs.Glob(data.FS, "recipes/*.json")
	if err != nil {
		t.Fatalf("glob recipes: %v", err)
	}
	var recipes []model.Recipe
	for _, m := range matches {
		rb, err := data.FS.ReadFile(m)
		if err != nil {
			t.Fatalf("read %s: %v", m, err)
		}
		var r model.Recipe
		if err := json.Unmarshal(rb, &r); err != nil {
			t.Fatalf("parse %s: %v", m, err)
		}
		recipes = append(recipes, r)
	}
	return ingMap, recipes, glossIDs
}

func findRecipe(t *testing.T, recipes []model.Recipe, slug string) model.Recipe {
	t.Helper()
	for _, r := range recipes {
		if r.Slug == slug {
			return r
		}
	}
	t.Fatalf("recipe %s not found", slug)
	return model.Recipe{}
}

func TestToGrams(t *testing.T) {
	ingMap, _, _ := loadFixtures(t)
	g, err := nutrition.ToGrams(ingMap["toor-dal"], 1, "cup")
	if err != nil || math.Abs(g-199.2) > 0.1 {
		t.Fatalf("expected ~199.2g for 1 cup toor-dal, got %.2f (err=%v)", g, err)
	}
	eggG, err := nutrition.ToGrams(ingMap["egg"], 2, "piece")
	if err != nil || eggG != 100 {
		t.Fatalf("expected 100g for 2 eggs, got %.2f (err=%v)", eggG, err)
	}
}

func TestEverySeedRecipeValid(t *testing.T) {
	ingMap, recipes, glossIDs := loadFixtures(t)
	if len(recipes) != 6 {
		t.Fatalf("expected 6 seed recipes, got %d", len(recipes))
	}
	for _, r := range recipes {
		t.Run(r.Slug, func(t *testing.T) {
			for _, g := range r.Groups {
				for _, item := range g.Items {
					ing, ok := ingMap[item.Ing]
					if !ok {
						t.Fatalf("missing ingredient %q", item.Ing)
					}
					grams, err := nutrition.ToGrams(ing, item.Qty, item.Unit)
					if err != nil || grams <= 0 {
						t.Fatalf("invalid grams for %s (%v %s): %.2f err=%v", item.Ing, item.Qty, item.Unit, grams, err)
					}
				}
			}
			for _, s := range r.Steps {
				if len(s.Text.EN) <= 5 || len(s.Text.HI) <= 5 {
					t.Fatalf("step missing bilingual text: %+v", s.Text)
				}
				for _, term := range s.Terms {
					if !glossIDs[term] {
						t.Fatalf("unknown glossary term %q", term)
					}
				}
			}
			summary := nutrition.Calculate(r, ingMap)
			if summary.NutritionPending {
				t.Fatalf("seed recipe should not have pending nutrition: %.1f%% missing", summary.MissingWeightPct)
			}
			if summary.PerServing.Kcal <= 80 || summary.PerServing.Kcal >= 900 {
				t.Fatalf("implausible kcal per serving: %.1f", summary.PerServing.Kcal)
			}
		})
	}
}

func TestNutritionScaling(t *testing.T) {
	ingMap, recipes, _ := loadFixtures(t)
	dal := findRecipe(t, recipes, "dal-tadka")
	per := nutrition.Calculate(dal, ingMap).PerServing.Kcal
	if diff := math.Abs(nutrition.TotalsFor(dal, ingMap, 8).Kcal - per*8); diff > 1e-5 {
		t.Fatalf("scaling mismatch for 8 servings: diff=%v", diff)
	}
	if diff := math.Abs(nutrition.TotalsFor(dal, ingMap, 2).Kcal - per*2); diff > 1e-5 {
		t.Fatalf("scaling mismatch for 2 servings: diff=%v", diff)
	}
}

func TestPendingNutritionOver10Percent(t *testing.T) {
	ingMap, _, _ := loadFixtures(t)
	r := model.Recipe{
		Slug:         "mystery-dish",
		BaseServings: 2,
		Groups: []model.IngredientGroup{
			{
				Items: []model.RecipeItem{
					{Ing: "onion", Qty: 100, Unit: "g"},
					{Ing: "unknown-spice-mix", Qty: 50, Unit: "g"},
				},
			},
		},
	}
	summary := nutrition.Calculate(r, ingMap)
	if !summary.NutritionPending {
		t.Fatalf("expected NutritionPending=true when 33%% unmatched, got %.1f%%", summary.MissingWeightPct)
	}
}

func TestDisplayAmount(t *testing.T) {
	ingMap, recipes, _ := loadFixtures(t)
	om := findRecipe(t, recipes, "masala-omelette")
	var egg model.RecipeItem
	for _, it := range om.Groups[0].Items {
		if it.Ing == "egg" {
			egg = it
			break
		}
	}
	if got := nutrition.DisplayAmount(egg, ingMap["egg"], 1.5, model.LangEN).Text; got != "3" {
		t.Fatalf("expected 3 eggs, got %q", got)
	}
	if got := nutrition.DisplayAmount(egg, ingMap["egg"], 0.25, model.LangEN).Text; got != "1" {
		t.Fatalf("expected 1 egg min, got %q", got)
	}

	dal := findRecipe(t, recipes, "dal-tadka")
	turmeric := dal.Groups[0].Items[2]
	if got := nutrition.DisplayAmount(turmeric, ingMap[turmeric.Ing], 1, model.LangEN).Text; got != "½ tsp" {
		t.Fatalf("expected '½ tsp', got %q", got)
	}
	if got := nutrition.DisplayAmount(turmeric, ingMap[turmeric.Ing], 1.5, model.LangEN).Text; got != "¾ tsp" {
		t.Fatalf("expected '¾ tsp', got %q", got)
	}
	if got := nutrition.DisplayAmount(turmeric, ingMap[turmeric.Ing], 1, model.LangHI).Text; got != "½ छोटा चम्मच" {
		t.Fatalf("expected '½ छोटा चम्मच', got %q", got)
	}
}

func TestDietLabels(t *testing.T) {
	ingMap, recipes, _ := loadFixtures(t)
	if got := nutrition.DietOf(findRecipe(t, recipes, "dal-tadka"), ingMap).Type; got != "veg" {
		t.Fatalf("dal-tadka expected veg, got %s", got)
	}
	if got := nutrition.DietOf(findRecipe(t, recipes, "masala-omelette"), ingMap).Type; got != "egg" {
		t.Fatalf("masala-omelette expected egg, got %s", got)
	}
	if got := nutrition.DietOf(findRecipe(t, recipes, "chicken-curry"), ingMap).Type; got != "nonveg" {
		t.Fatalf("chicken-curry expected nonveg, got %s", got)
	}

	contains := func(list []string, target string) bool {
		for _, v := range list {
			if v == target {
				return true
			}
		}
		return false
	}
	if !contains(nutrition.DietOf(findRecipe(t, recipes, "paneer-bhurji"), ingMap).Allergens, "dairy") {
		t.Fatal("paneer-bhurji should flag dairy allergen")
	}
	if !contains(nutrition.DietOf(findRecipe(t, recipes, "kanda-poha"), ingMap).Allergens, "peanuts") {
		t.Fatal("kanda-poha should flag peanuts allergen")
	}
	if !nutrition.Calculate(findRecipe(t, recipes, "paneer-bhurji"), ingMap).HighProtein {
		t.Fatal("paneer-bhurji should count as high protein")
	}
}

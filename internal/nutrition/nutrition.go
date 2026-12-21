package nutrition

import (
	"fmt"
	"math"
	"sort"
	"strings"

	"github.com/dhawalhost/phodnidiaries/internal/model"
)

// MLPer defines the published site kitchen measures in millilitres.
var MLPer = map[string]float64{
	"tsp":    5,
	"tbsp":   15,
	"cup":    240,
	"katori": 150,
}

// DailyRef defines ICMR-NIN 2020 reference adult daily values (prototype).
var DailyRef = model.Nutrients{
	Kcal:    2000,
	Protein: 54,
	Carbs:   275,
	Fat:     60,
	SatFat:  20,
	Fibre:   30,
	Sugar:   50,
	Sodium:  2000,
	Iron:    19,
	Calcium: 1000,
	VitC:    80,
}

// HighProteinG is the published definition for the "High protein" badge (per serving).
const HighProteinG = 15.0

// ToGrams converts a quantity in kitchen units to edible grams.
func ToGrams(ing model.Ingredient, qty float64, unit string) (float64, error) {
	if qty < 0 {
		return 0, fmt.Errorf("negative quantity for %s", ing.ID)
	}
	if unit == "g" {
		return qty, nil
	}
	if ing.GramsPer != nil {
		if fixed, ok := ing.GramsPer[unit]; ok {
			return qty * fixed, nil
		}
	}
	if unit == "pinch" {
		return qty * 0.3, nil
	}
	if unit == "ml" {
		density := 1.0
		if ing.DensityGPerMl != nil {
			density = *ing.DensityGPerMl
		}
		return qty * density, nil
	}
	if ml, ok := MLPer[unit]; ok {
		if ing.DensityGPerMl == nil {
			return 0, fmt.Errorf("no density for %s", ing.ID)
		}
		return qty * ml * (*ing.DensityGPerMl), nil
	}
	return 0, fmt.Errorf("can't convert %s for %s", unit, ing.ID)
}

func addNutrients(dst *model.Nutrients, src model.Nutrients, factor float64) {
	dst.Kcal += src.Kcal * factor
	dst.Protein += src.Protein * factor
	dst.Carbs += src.Carbs * factor
	dst.Fat += src.Fat * factor
	dst.SatFat += src.SatFat * factor
	dst.Fibre += src.Fibre * factor
	dst.Sugar += src.Sugar * factor
	dst.Sodium += src.Sodium * factor
	dst.Iron += src.Iron * factor
	dst.Calcium += src.Calcium * factor
	dst.VitC += src.VitC * factor
}

func scaleNutrients(src model.Nutrients, factor float64) model.Nutrients {
	return model.Nutrients{
		Kcal:    src.Kcal * factor,
		Protein: src.Protein * factor,
		Carbs:   src.Carbs * factor,
		Fat:     src.Fat * factor,
		SatFat:  src.SatFat * factor,
		Fibre:   src.Fibre * factor,
		Sugar:   src.Sugar * factor,
		Sodium:  src.Sodium * factor,
		Iron:    src.Iron * factor,
		Calcium: src.Calcium * factor,
		VitC:    src.VitC * factor,
	}
}

func approxUnmatchedGrams(item model.RecipeItem) float64 {
	if item.Unit == "g" {
		return item.Qty
	}
	if ml, ok := MLPer[item.Unit]; ok {
		return item.Qty * ml
	}
	switch item.Unit {
	case "ml":
		return item.Qty
	case "piece":
		return item.Qty * 80
	case "clove":
		return item.Qty * 4
	case "inch":
		return item.Qty * 10
	case "pinch":
		return item.Qty * 0.3
	case "leaves":
		return item.Qty * 0.5
	default:
		return item.Qty * 15
	}
}

// Calculate computes nutrition per serving, totals, missing weight %, and pending state.
// Per spec: if >10% of recipe weight is unmatched, NutritionPending is set to true.
func Calculate(recipe model.Recipe, ingMap map[string]model.Ingredient) model.NutritionSummary {
	var totals model.Nutrients
	matchedWeight := 0.0
	unmatchedWeight := 0.0

	for _, g := range recipe.Groups {
		for _, item := range g.Items {
			if item.Optional {
				continue
			}
			ing, ok := ingMap[item.Ing]
			if !ok {
				unmatchedWeight += approxUnmatchedGrams(item)
				continue
			}
			grams, err := ToGrams(ing, item.Qty, item.Unit)
			if err != nil {
				unmatchedWeight += approxUnmatchedGrams(item)
				continue
			}
			matchedWeight += grams
			addNutrients(&totals, ing.Per100g, grams/100.0)
		}
	}

	servings := float64(recipe.BaseServings)
	if servings <= 0 {
		servings = 1
	}
	per := scaleNutrients(totals, 1.0/servings)
	totalWeight := matchedWeight + unmatchedWeight
	missingPct := 0.0
	if totalWeight > 0 {
		missingPct = (unmatchedWeight / totalWeight) * 100.0
	}

	return model.NutritionSummary{
		PerServing:       per,
		Totals:           totals,
		MissingWeightPct: math.Round(missingPct*10) / 10,
		NutritionPending: missingPct > 10.0,
		HighProtein:      per.Protein >= HighProteinG && missingPct <= 10.0,
	}
}

// TotalsFor returns whole-dish nutrition scaled for the requested number of servings.
func TotalsFor(recipe model.Recipe, ingMap map[string]model.Ingredient, servings int) model.Nutrients {
	summary := Calculate(recipe, ingMap)
	return scaleNutrients(summary.PerServing, float64(servings))
}

// DietOf calculates diet type (veg, egg, nonveg), Jain, no-onion-garlic, vegan, and allergens.
func DietOf(recipe model.Recipe, ingMap map[string]model.Ingredient) model.DietInfo {
	flags := make(map[string]bool)
	allergenSet := make(map[string]bool)

	for _, g := range recipe.Groups {
		for _, item := range g.Items {
			if item.Optional {
				continue
			}
			ing, ok := ingMap[item.Ing]
			if !ok {
				continue
			}
			for _, f := range ing.Flags {
				flags[f] = true
			}
			for _, a := range ing.Allergens {
				allergenSet[a] = true
			}
		}
	}

	dietType := "veg"
	if flags["meat"] {
		dietType = "nonveg"
	} else if flags["egg"] {
		dietType = "egg"
	}
	noOnionGarlic := !flags["onionGarlic"]
	allergens := make([]string, 0, len(allergenSet))
	for a := range allergenSet {
		allergens = append(allergens, a)
	}
	sort.Strings(allergens)

	return model.DietInfo{
		Type:          dietType,
		NoOnionGarlic: noOnionGarlic,
		Jain:          dietType == "veg" && noOnionGarlic && !flags["rootVeg"] && !flags["honey"],
		Vegan:         dietType == "veg" && !flags["dairy"] && !flags["honey"],
		Allergens:     allergens,
	}
}

// TotalMin returns combined prep and cook time in minutes.
func TotalMin(r model.Recipe) int {
	return r.PrepMin + r.CookMin
}

// DisplayAmountResult represents a rounded, human-friendly kitchen amount.
type DisplayAmountResult struct {
	Text   string  `json:"text"`
	Approx bool    `json:"approx"`
	Grams  float64 `json:"grams"`
}

func roundTo(x, step float64) float64 {
	return math.Round(x/step) * step
}

func fractionText(x float64) string {
	whole := int(math.Floor(x + 1e-9))
	rest := x - float64(whole)
	frac := ""
	switch {
	case math.Abs(rest-0.25) < 0.01:
		frac = "¼"
	case math.Abs(rest-0.5) < 0.01:
		frac = "½"
	case math.Abs(rest-0.75) < 0.01:
		frac = "¾"
	}
	if whole == 0 && frac != "" {
		return frac
	}
	return fmt.Sprintf("%d%s", whole, frac)
}

var unitLabels = map[string]struct {
	en [2]string
	hi string
}{
	"g":      {en: [2]string{"g", "g"}, hi: "ग्राम"},
	"ml":     {en: [2]string{"ml", "ml"}, hi: "मि.ली."},
	"tsp":    {en: [2]string{"tsp", "tsp"}, hi: "छोटा चम्मच"},
	"tbsp":   {en: [2]string{"tbsp", "tbsp"}, hi: "बड़ा चम्मच"},
	"cup":    {en: [2]string{"cup", "cups"}, hi: "कप"},
	"katori": {en: [2]string{"katori", "katoris"}, hi: "कटोरी"},
	"pinch":  {en: [2]string{"pinch", "pinches"}, hi: "चुटकी"},
	"piece":  {en: [2]string{"piece", "pieces"}, hi: "पीस"},
	"clove":  {en: [2]string{"clove", "cloves"}, hi: "कली"},
	"inch":   {en: [2]string{"inch", "inch"}, hi: "इंच"},
	"leaves": {en: [2]string{"leaves", "leaves"}, hi: "पत्ते"},
}

var halvables = map[string]bool{
	"onion": true, "tomato": true, "potato": true, "capsicum": true, "carrot": true,
}

// DisplayAmount scales and sensibly rounds a recipe ingredient for display.
func DisplayAmount(item model.RecipeItem, ing model.Ingredient, factor float64, lang model.Lang) DisplayAmountResult {
	raw := item.Qty * factor
	shown := raw

	switch item.Unit {
	case "tsp", "tbsp", "cup", "katori", "inch":
		shown = math.Max(0.25, roundTo(raw, 0.25))
	case "piece":
		if halvables[ing.ID] {
			shown = math.Max(0.5, roundTo(raw, 0.5))
		} else {
			shown = math.Max(1, math.Round(raw))
		}
	case "clove", "pinch":
		shown = math.Max(1, math.Round(raw))
	case "leaves":
		shown = math.Max(2, roundTo(raw, 2))
	case "g":
		if raw >= 50 {
			shown = roundTo(raw, 5)
		} else {
			shown = math.Max(1, math.Round(raw))
		}
	case "ml":
		if raw >= 100 {
			shown = roundTo(raw, 10)
		} else {
			shown = math.Max(5, roundTo(raw, 5))
		}
	}

	approx := raw > 0 && math.Abs(shown-raw)/raw > 0.15
	var num string
	switch item.Unit {
	case "g", "ml", "clove", "pinch", "leaves":
		num = fmt.Sprintf("%d", int(math.Round(shown)))
	default:
		num = fractionText(shown)
	}

	var text string
	if item.Unit == "piece" {
		if ing.PieceName != nil && strings.HasPrefix(ing.PieceName.EN, "medium") {
			if lang == model.LangHI {
				text = num + " मध्यम"
			} else {
				text = num + " medium"
			}
		} else {
			text = num
		}
	} else {
		lbl, ok := unitLabels[item.Unit]
		if !ok {
			text = fmt.Sprintf("%s %s", num, item.Unit)
		} else if lang == model.LangHI {
			text = fmt.Sprintf("%s %s", num, lbl.hi)
		} else {
			idx := 0
			if shown > 1 {
				idx = 1
			}
			text = fmt.Sprintf("%s %s", num, lbl.en[idx])
		}
	}

	grams, err := ToGrams(ing, shown, item.Unit)
	if err != nil {
		grams = approxUnmatchedGrams(model.RecipeItem{Qty: shown, Unit: item.Unit})
	}
	return DisplayAmountResult{Text: text, Approx: approx, Grams: grams}
}

// Enrich attaches computed DietInfo and NutritionSummary to a Recipe.
func Enrich(recipe model.Recipe, ingMap map[string]model.Ingredient) model.EnrichedRecipe {
	return model.EnrichedRecipe{
		Recipe:    recipe,
		Diet:      DietOf(recipe, ingMap),
		Nutrition: Calculate(recipe, ingMap),
	}
}

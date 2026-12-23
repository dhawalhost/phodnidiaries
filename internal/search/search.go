package search

import (
	"sort"
	"strings"
	"unicode"

	"github.com/dhawalhost/phodnidiaries/internal/model"
	"github.com/dhawalhost/phodnidiaries/internal/nutrition"
)

// Normalise folds Latin, Hinglish, and Devanagari spellings together:
// "daal" -> "dal", "paneer" -> "paner", "jeera" -> "jira", "दाल" -> "दल"/"दाल".
func Normalise(s string) string {
	s = strings.ToLower(s)
	// Strip Devanagari nukta (093c), chandrabindu (0901), anusvara (0902)
	// and common Latin combining marks (0300-036f).
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range s {
		if (r >= 0x0300 && r <= 0x036f) || r == 0x093c || r == 0x0901 || r == 0x0902 {
			continue
		}
		b.WriteRune(r)
	}
	t := b.String()
	t = strings.ReplaceAll(t, "aa", "a")
	t = strings.ReplaceAll(t, "ee", "i")
	t = strings.ReplaceAll(t, "oo", "u")
	t = strings.ReplaceAll(t, "w", "v")

	// Collapse doubled runes and convert non-letter/non-number to single spaces.
	var out []rune
	var prev rune
	lastSpace := true
	for _, r := range t {
		if unicode.IsLetter(r) || unicode.IsNumber(r) || unicode.IsMark(r) {
			if r != prev {
				out = append(out, r)
				prev = r
			}
			lastSpace = false
		} else if !lastSpace {
			out = append(out, ' ')
			prev = 0
			lastSpace = true
		}
	}
	return strings.TrimSpace(string(out))
}

func recipeIndex(r model.Recipe, ingMap map[string]model.Ingredient) string {
	parts := []string{r.Title.EN, r.Title.HI, r.Region.EN, r.Region.HI}
	parts = append(parts, r.Keywords...)
	parts = append(parts, r.Tags...)
	for _, g := range r.Groups {
		for _, item := range g.Items {
			if ing, ok := ingMap[item.Ing]; ok {
				parts = append(parts, ing.Name.EN, ing.Name.HI)
				parts = append(parts, ing.Aliases...)
			} else if item.RawName != "" {
				parts = append(parts, item.RawName)
			}
		}
	}
	return Normalise(strings.Join(parts, " "))
}

// hasWordPrefix reports whether any word in hay starts with w. Matching whole-word
// prefixes (not any substring) keeps "anda" (egg) from matching "kanda" (onion),
// while still finding "paneer" as you type "pan".
func hasWordPrefix(hay, w string) bool {
	if strings.Contains(w, " ") {
		return strings.HasPrefix(hay, w) || strings.Contains(hay, " "+w)
	}
	for _, f := range strings.Fields(hay) {
		if strings.HasPrefix(f, w) {
			return true
		}
	}
	return false
}

// SearchRecipes scores recipes against a query. Title matches rank above ingredient matches.
func SearchRecipes(recipes []model.EnrichedRecipe, ingMap map[string]model.Ingredient, query string) []model.EnrichedRecipe {
	q := Normalise(query)
	if q == "" {
		return recipes
	}
	words := strings.Fields(q)
	type scored struct {
		r     model.EnrichedRecipe
		score int
	}
	var results []scored
	for _, r := range recipes {
		idx := recipeIndex(r.Recipe, ingMap)
		title := Normalise(r.Title.EN + " " + r.Title.HI + " " + strings.Join(r.Keywords, " "))
		score := 0
		ok := true
		for _, w := range words {
			if hasWordPrefix(title, w) {
				score += 3
			} else if hasWordPrefix(idx, w) {
				score += 1
			} else {
				ok = false
				break
			}
		}
		if ok && score > 0 {
			results = append(results, scored{r: r, score: score})
		}
	}
	sort.SliceStable(results, func(i, j int) bool {
		return results[i].score > results[j].score
	})
	out := make([]model.EnrichedRecipe, len(results))
	for i, s := range results {
		out[i] = s.r
	}
	return out
}

// Suggestions returns autocomplete dish and ingredient suggestions after 2+ characters.
func Suggestions(recipes []model.EnrichedRecipe, ingMap map[string]model.Ingredient, query string, lang model.Lang) []model.SuggestionItem {
	q := Normalise(query)
	if len([]rune(strings.TrimSpace(query))) < 2 || q == "" {
		return []model.SuggestionItem{}
	}
	var out []model.SuggestionItem
	seen := make(map[string]bool)

	for _, r := range recipes {
		titleNorm := Normalise(r.Title.EN + " " + r.Title.HI + " " + strings.Join(r.Keywords, " "))
		if hasWordPrefix(titleNorm, q) {
			label := r.Title.Get(lang)
			if !seen["d:"+label] {
				seen["d:"+label] = true
				out = append(out, model.SuggestionItem{
					Label: label,
					Sub:   r.Region.Get(lang),
					Slug:  r.Slug,
					Kind:  "dish",
				})
			}
		}
		if len(out) >= 6 {
			return out
		}
	}

	for _, ing := range ingMap {
		hay := Normalise(ing.Name.EN + " " + ing.Name.HI + " " + strings.Join(ing.Aliases, " "))
		if hasWordPrefix(hay, q) {
			label := strings.Split(ing.Name.Get(lang), " (")[0]
			if !seen["i:"+label] {
				seen["i:"+label] = true
				out = append(out, model.SuggestionItem{
					Label: label,
					Kind:  "ingredient",
				})
			}
		}
		if len(out) >= 6 {
			return out
		}
	}
	return out
}

// FilterParams captures both quick chip filters and bottom-sheet advanced filters.
type FilterParams struct {
	Chips      []string
	MaxMin     int
	Difficulty int
	Region     string
	MaxKcal    float64
	MinProtein float64
}

// FilterRecipes filters enriched recipes by chips and bottom-sheet criteria.
func FilterRecipes(recipes []model.EnrichedRecipe, fp FilterParams) []model.EnrichedRecipe {
	var out []model.EnrichedRecipe
	regionNorm := Normalise(fp.Region)
	for _, r := range recipes {
		ok := true
		for _, chip := range fp.Chips {
			switch chip {
			case "veg":
				if r.Diet.Type != "veg" {
					ok = false
				}
			case "nonveg":
				if r.Diet.Type != "nonveg" {
					ok = false
				}
			case "egg":
				if r.Diet.Type != "egg" {
					ok = false
				}
			case "jain":
				if !r.Diet.Jain {
					ok = false
				}
			case "no-og":
				if !r.Diet.NoOnionGarlic {
					ok = false
				}
			case "quick":
				if nutrition.TotalMin(r.Recipe) >= 30 {
					ok = false
				}
			case "beginner":
				if r.Difficulty != 1 {
					ok = false
				}
			case "protein":
				if !r.Nutrition.HighProtein {
					ok = false
				}
			}
			if !ok {
				break
			}
		}
		if !ok {
			continue
		}
		if fp.MaxMin > 0 && nutrition.TotalMin(r.Recipe) > fp.MaxMin {
			continue
		}
		if fp.Difficulty > 0 && r.Difficulty > fp.Difficulty {
			continue
		}
		if regionNorm != "" && !strings.Contains(Normalise(r.Region.EN+" "+r.Region.HI), regionNorm) {
			continue
		}
		if fp.MaxKcal > 0 && r.Nutrition.PerServing.Kcal > fp.MaxKcal {
			continue
		}
		if fp.MinProtein > 0 && r.Nutrition.PerServing.Protein < fp.MinProtein {
			continue
		}
		out = append(out, r)
	}
	return out
}

// MainIngredients returns required non-pantry ingredient IDs for a recipe.
func MainIngredients(r model.Recipe, ingMap map[string]model.Ingredient) []string {
	seen := make(map[string]bool)
	var ids []string
	for _, g := range r.Groups {
		for _, item := range g.Items {
			if item.Optional {
				continue
			}
			if ing, ok := ingMap[item.Ing]; ok && ing.Pantry {
				continue
			}
			if !seen[item.Ing] {
				seen[item.Ing] = true
				ids = append(ids, item.Ing)
			}
		}
	}
	return ids
}

// KitchenMatch pairs a recipe with missing non-pantry ingredients.
type KitchenMatch struct {
	Recipe  model.EnrichedRecipe `json:"recipe"`
	Missing []string             `json:"missing"`
}

// KitchenMatches sorts recipes by fewest missing ingredients.
func KitchenMatches(recipes []model.EnrichedRecipe, ingMap map[string]model.Ingredient, have []string) []KitchenMatch {
	haveSet := make(map[string]bool, len(have))
	for _, h := range have {
		haveSet[h] = true
	}
	matches := make([]KitchenMatch, 0, len(recipes))
	for _, r := range recipes {
		var missing []string
		for _, id := range MainIngredients(r.Recipe, ingMap) {
			if !haveSet[id] {
				missing = append(missing, id)
			}
		}
		matches = append(matches, KitchenMatch{Recipe: r, Missing: missing})
	}
	sort.SliceStable(matches, func(i, j int) bool {
		return len(matches[i].Missing) < len(matches[j].Missing)
	})
	return matches
}

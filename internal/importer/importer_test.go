package importer_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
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

func TestBYOKOpenAICompatibleImportAndNoKeyLeak(t *testing.T) {
	var gotAuth string
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"{\"title\":{\"en\":\"Quick Jeera Dal\",\"hi\":\"झटपट जीरा दाल\"},\"baseServings\":2,\"groups\":[{\"name\":{\"en\":\"Main\",\"hi\":\"मुख्य\"},\"items\":[{\"rawName\":\"toor dal\",\"qty\":1,\"unit\":\"cup\"},{\"rawName\":\"ghee\",\"qty\":1,\"unit\":\"tbsp\"}]}],\"steps\":[{\"text\":{\"en\":\"Pressure cook dal for 3 whistles.\",\"hi\":\"दाल 3 सीटी पकाएँ।\"}}]}"}}]}`))
	}))
	defer ts.Close()

	s := newTestStore()
	p := importer.New(s)
	p.SetStageDelay(0)
	p.AllowPrivateURLs(true) // the fake AI server runs on 127.0.0.1

	secretKey := "sk-super-secret-test-key-123"
	job := p.RunSync(importer.Request{
		SourceType: "text",
		RawText:    "Quick Jeera Dal",
		LLM: &importer.LLMOverride{
			Mode:     "byok",
			Provider: "custom",
			BaseURL:  ts.URL,
			APIKey:   secretKey,
			Model:    "grok-3-mini",
		},
	})

	if gotAuth != "Bearer "+secretKey {
		t.Fatalf("expected Bearer auth header, got %q", gotAuth)
	}
	if job.Stage != "done" || job.Recipe == nil || job.Nutrition == nil {
		t.Fatalf("expected done job, got stage=%s err=%s", job.Stage, job.Error)
	}
	if !strings.HasPrefix(job.ModelUsed, "byok:") {
		t.Fatalf("expected byok model tag, got %q", job.ModelUsed)
	}
	if job.Nutrition.PerServing.Kcal <= 0 {
		t.Fatalf("expected computed nutrition from Go, got %.1f", job.Nutrition.PerServing.Kcal)
	}
	rawJSON, _ := json.Marshal(job)
	if strings.Contains(string(rawJSON), secretKey) {
		t.Fatal("secret API key leaked into serialized ImportJob")
	}
}

func TestPasteJSONImport(t *testing.T) {
	s := newTestStore()
	p := importer.New(s)
	p.SetStageDelay(0)

	pasted := `Here is your JSON:
{"title":{"en":"CLI Rajma","hi":"सीएलआई राजमा"},"baseServings":2,"groups":[{"name":{"en":"Main","hi":"मुख्य"},"items":[{"rawName":"rajma","qty":1,"unit":"cup"}]}],"steps":[{"text":{"en":"Boil rajma hard for 10 min.","hi":"राजमा 10 मिनट उबालें।"}}]}`

	job := p.RunSync(importer.Request{
		SourceType: "json",
		RawText:    pasted,
		LLM:        &importer.LLMOverride{Mode: "json"},
	})
	if job.Stage != "done" || job.Recipe == nil || job.Nutrition == nil {
		t.Fatalf("expected done job, got stage=%s err=%s", job.Stage, job.Error)
	}
	if job.ModelUsed != "user-cli-json-bridge" {
		t.Fatalf("unexpected modelUsed: %q", job.ModelUsed)
	}
	if len(job.SafetyWarnings) == 0 || job.SafetyWarnings[0].Code != "BOIL_RAJMA_HARD" {
		t.Fatalf("expected BOIL_RAJMA_HARD safety warning, got %+v", job.SafetyWarnings)
	}
}

func TestLocalCLIDisabledByDefault(t *testing.T) {
	t.Setenv("ENABLE_LOCAL_CLI", "false")
	s := newTestStore()
	p := importer.New(s)
	p.SetStageDelay(0)

	job := p.RunSync(importer.Request{
		SourceType: "text",
		RawText:    "Simple Poha",
		LLM:        &importer.LLMOverride{Mode: "cli", CLI: "claude"},
	})
	if job.Stage != "error" || !strings.Contains(job.Error, "ENABLE_LOCAL_CLI=true") {
		t.Fatalf("expected CLI disabled error, got stage=%s err=%s", job.Stage, job.Error)
	}
}

func TestBuildCLIArgsAndAllowlist(t *testing.T) {
	prompt := "TEST_PROMPT"
	cases := map[string][]string{
		"claude":       {"-p", prompt, "--output-format", "text", "--tools", "", "--strict-mcp-config"},
		"codex":        {"exec", prompt},
		"gemini":       {"-p", prompt},
		"cursor-agent": {"--print", "--output-format", "text", prompt},
		"agy":          {"-p", prompt},
		"grok":         {"-p", prompt},
	}
	for cli, want := range cases {
		got := importer.BuildCLIArgs(cli, prompt)
		if strings.Join(got, "\x00") != strings.Join(want, "\x00") {
			t.Fatalf("%s args mismatch: got %v, want %v", cli, got, want)
		}
	}
	if _, err := importer.RunSubscriptionCLI(context.Background(), "bash", "evil"); err == nil || !strings.Contains(err.Error(), "allowlist") {
		t.Fatalf("expected allowlist error for bash, got %v", err)
	}
}

func TestImportNormalizesUnitsAndNeverSerializesNullSlices(t *testing.T) {
	s := newTestStore()
	p := importer.New(s)
	p.SetStageDelay(0)

	pasted := `{"title":{"en":"Test Rajma","hi":"टेस्ट राजमा"},"baseServings":4,"groups":[{"name":{"en":"Ingredients","hi":"सामग्री"},"items":[{"rawName":"water","qty":3,"unit":"cups"},{"rawName":"onion","qty":2,"unit":"medium"}]}],"steps":[{"text":{"en":"Simmer gently.","hi":"धीमी आँच पर पकाएँ।"}}]}`

	job := p.RunSync(importer.Request{
		SourceType: "json",
		RawText:    pasted,
		LLM:        &importer.LLMOverride{Mode: "json"},
	})
	if job.Stage != "done" || job.Recipe == nil {
		t.Fatalf("expected done job, got stage=%s err=%s", job.Stage, job.Error)
	}
	items := job.Recipe.Groups[0].Items
	if items[0].Unit != "cup" || items[1].Unit != "piece" {
		t.Fatalf("expected normalized units cup & piece, got %q & %q", items[0].Unit, items[1].Unit)
	}
	raw, err := json.Marshal(job)
	if err != nil {
		t.Fatal(err)
	}
	out := string(raw)
	for _, bad := range []string{`"flags":null`, `"duplicates":null`, `"safetyWarnings":null`, `"tags":null`, `"keywords":null`} {
		if strings.Contains(out, bad) {
			t.Fatalf("serialized ImportJob must not contain %s: %s", bad, out)
		}
	}
}

func TestUserSuppliedURLsCannotReachInternalAddresses(t *testing.T) {
	hits := 0
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"{}"}}]}`))
	}))
	defer ts.Close()

	s := newTestStore()
	p := importer.New(s) // ALLOW_PRIVATE_URLS is not set: guard is on
	p.SetStageDelay(0)

	// Recipe link pointing at the server's own network.
	p.RunSync(importer.Request{SourceType: "website", URL: ts.URL + "/internal-only"})
	// Custom AI endpoint pointing at the server's own network.
	p.RunSync(importer.Request{
		SourceType: "text",
		RawText:    "Quick Jeera Dal",
		LLM:        &importer.LLMOverride{Mode: "byok", Provider: "custom", BaseURL: ts.URL, APIKey: "k"},
	})
	if hits != 0 {
		t.Fatalf("internal server was reached %d times", hits)
	}
}

// Imports must never invent a recipe: unreadable sources fail with a clear,
// bilingual reason instead of returning a built-in sample.
func TestUnreadableSourcesFailClearly(t *testing.T) {
	s := newTestStore()
	p := importer.New(s) // guard on: the loopback link below can't be fetched
	p.SetStageDelay(0)

	cases := []struct {
		name string
		req  importer.Request
		want string
	}{
		{"empty text", importer.Request{SourceType: "text"}, "Paste or type a recipe first"},
		{"photo without text", importer.Request{SourceType: "photo", PhotoDataURL: "data:image/png;base64,AAAA"}, "Reading recipes from photos isn't switched on yet"},
		{"website without link or text", importer.Request{SourceType: "website"}, "Add a recipe link"},
		{"website with no readable recipe", importer.Request{SourceType: "website", URL: "http://127.0.0.1:1/recipe"}, "couldn't find a recipe on that page"},
		{"video without text", importer.Request{SourceType: "video", URL: "https://www.youtube.com/watch?v=abc"}, "can't read videos yet"},
		{"instagram without caption", importer.Request{SourceType: "video", URL: "https://www.instagram.com/reel/abc"}, "don't read Instagram"},
	}
	for _, c := range cases {
		job := p.RunSync(c.req)
		if job.Stage != "error" {
			t.Errorf("%s: stage = %q, want error", c.name, job.Stage)
			continue
		}
		if !strings.Contains(job.StageMessage.EN, c.want) || job.StageMessage.HI == "" {
			t.Errorf("%s: message = %+v, want EN containing %q and a Hindi message", c.name, job.StageMessage, c.want)
		}
		if job.Recipe != nil {
			t.Errorf("%s: should not produce a recipe, got %q", c.name, job.Recipe.Title.EN)
		}
	}
}

func TestPastedTextStillWorksForEverySource(t *testing.T) {
	s := newTestStore()
	p := importer.New(s)
	p.SetStageDelay(0)
	text := "Quick Jeera Rice\nServes 2\nIngredients:\n- 1 cup basmati rice\n- 1 tsp cumin\n- 2 cups water\nSteps:\n1. Rinse rice.\n2. Cook with cumin and water for 12 minutes."
	for _, src := range []string{"text", "photo", "website", "video"} {
		job := p.RunSync(importer.Request{SourceType: src, RawText: text, URL: "https://www.instagram.com/reel/abc"})
		if job.Stage != "done" {
			t.Errorf("%s with pasted text: stage = %q (%s)", src, job.Stage, job.Error)
		}
	}
}

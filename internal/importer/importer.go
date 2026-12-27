package importer

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"github.com/dhawalhost/phodnidiaries/internal/netguard"
	"io"
	"net/http"
	"os"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/dhawalhost/phodnidiaries/internal/model"
	"github.com/dhawalhost/phodnidiaries/internal/nutrition"
	"github.com/dhawalhost/phodnidiaries/internal/search"
	"github.com/dhawalhost/phodnidiaries/internal/store"
)

// LLMOverride holds optional per-user LLM settings passed per request via headers.
// APIKey is never serialized to JSON, logged, or persisted in the database.
type LLMOverride struct {
	Mode     string `json:"mode"`     // default | byok | cli | json
	Provider string `json:"provider"` // anthropic | gemini | openai | grok | custom
	APIKey   string `json:"-"`        // strictly ephemeral, header-only
	Model    string `json:"model"`
	BaseURL  string `json:"baseUrl"`
	CLI      string `json:"cli"` // allowlisted: claude | codex | gemini | cursor-agent | agy | grok
}

// Request describes an AI recipe import request.
type Request struct {
	SourceType   string                  `json:"sourceType"` // text | photo | website | video | json
	RawText      string                  `json:"rawText"`
	URL          string                  `json:"url"`
	PhotoDataURL string                  `json:"photoDataUrl"`
	SampleKey    string                  `json:"sampleKey"`
	Lang         string                  `json:"lang"`
	AuthorName   string                  `json:"authorName"`
	UserID       string                  `json:"-"`
	LLM          *LLMOverride            `json:"-"`
	RuntimeAI    *model.AISettingsConfig `json:"-"`
}

var allowedCLIs = []string{"claude", "codex", "gemini", "cursor-agent", "agy", "grok"}

// AllowedCLIs returns a copy of the allowlisted subscription CLI binary names.
func AllowedCLIs() []string {
	out := make([]string, len(allowedCLIs))
	copy(out, allowedCLIs)
	return out
}

// DetectInstalledCLIs returns the allowlisted subscription CLIs currently found on PATH.
func DetectInstalledCLIs() []string {
	detected := []string{}
	for _, bin := range allowedCLIs {
		if _, err := exec.LookPath(bin); err == nil {
			detected = append(detected, bin)
		}
	}
	return detected
}

// Pipeline runs the 10-step AI import pipeline asynchronously.
type Pipeline struct {
	store          store.Repository
	anthropicKey   string
	geminiKey      string
	enableLocalCLI bool
	availableCLIs  []string
	stageDelay     time.Duration
	httpClient     *http.Client // fixed, trusted AI API endpoints only
	// userURLClient fetches URLs that users supply (recipe links, custom AI base URLs).
	// It refuses internal addresses unless ALLOW_PRIVATE_URLS=true (local development).
	userURLClient *http.Client
}

// New creates a Pipeline. Reads ANTHROPIC_API_KEY / GEMINI_API_KEY / ENABLE_LOCAL_CLI from environment.
func New(s store.Repository) *Pipeline {
	enableCLI := strings.EqualFold(strings.TrimSpace(os.Getenv("ENABLE_LOCAL_CLI")), "true")
	var detected []string
	if enableCLI {
		detected = DetectInstalledCLIs()
	}
	return &Pipeline{
		store:          s,
		anthropicKey:   strings.TrimSpace(os.Getenv("ANTHROPIC_API_KEY")),
		geminiKey:      strings.TrimSpace(os.Getenv("GEMINI_API_KEY")),
		enableLocalCLI: enableCLI,
		availableCLIs:  detected,
		stageDelay:     260 * time.Millisecond,
		httpClient:     &http.Client{Timeout: 30 * time.Second},
		userURLClient:  netguard.NewClient(30*time.Second, allowPrivateURLs()),
	}
}

func allowPrivateURLs() bool {
	return strings.EqualFold(strings.TrimSpace(os.Getenv("ALLOW_PRIVATE_URLS")), "true")
}

// AllowPrivateURLs lets user-supplied URLs reach private and loopback addresses.
// Only for tests and local development (e.g. a local Ollama endpoint); never in production.
func (p *Pipeline) AllowPrivateURLs(allow bool) {
	p.userURLClient = netguard.NewClient(30*time.Second, allow)
}

// LocalCLIStatus reports whether local CLI execution is enabled and which allowlisted CLIs were found on PATH.
func (p *Pipeline) LocalCLIStatus() (bool, []string) {
	out := make([]string, len(p.availableCLIs))
	copy(out, p.availableCLIs)
	return p.enableLocalCLI, out
}

// SetStageDelay lets tests run without waiting for UI animation delays.
func (p *Pipeline) SetStageDelay(d time.Duration) {
	p.stageDelay = d
}

// LLMConfigured reports whether a live LLM API key is configured.
func (p *Pipeline) LLMConfigured() (bool, string) {
	if p.anthropicKey != "" {
		return true, "anthropic"
	}
	if p.geminiKey != "" {
		return true, "gemini"
	}
	return false, ""
}

func newJobID() string {
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	return "imp-" + hex.EncodeToString(b)
}

// Start creates an ImportJob and runs the pipeline in a background goroutine.
func (p *Pipeline) Start(req Request) model.ImportJob {
	if req.SourceType == "" {
		req.SourceType = "text"
	}
	if (req.SourceType == "website" || req.SourceType == "video") && req.URL != "" {
		if cached, ok := p.store.LookupCachedURL(req.URL); ok && cached.Stage == "done" {
			return cached
		}
	}

	job := model.ImportJob{
		ID:         newJobID(),
		UserID:     req.UserID,
		SourceType: req.SourceType,
		Stage:      "reading",
		StageMessage: model.T{
			EN: "Reading your recipe...",
			HI: "आपकी रेसिपी पढ़ रहे हैं...",
		},
		Flags:          []model.ImportFlag{},
		Duplicates:     []model.DuplicateMatch{},
		SafetyWarnings: []model.SafetyWarning{},
		CreatedAt:      time.Now().UTC(),
	}
	p.store.SaveImportJob(job)

	go p.run(job.ID, req)
	return job
}

// RunSync executes the import synchronously (useful for unit tests).
func (p *Pipeline) RunSync(req Request) model.ImportJob {
	if req.SourceType == "" {
		req.SourceType = "text"
	}
	job := model.ImportJob{
		ID:             newJobID(),
		SourceType:     req.SourceType,
		Stage:          "reading",
		Flags:          []model.ImportFlag{},
		Duplicates:     []model.DuplicateMatch{},
		SafetyWarnings: []model.SafetyWarning{},
		CreatedAt:      time.Now().UTC(),
	}
	p.store.SaveImportJob(job)
	p.run(job.ID, req)
	out, _ := p.store.GetImportJob(job.ID)
	return out
}

func (p *Pipeline) updateStage(id, stage string, msg model.T) {
	job, ok := p.store.GetImportJob(id)
	if !ok {
		return
	}
	job.Stage = stage
	job.StageMessage = msg
	p.store.SaveImportJob(job)
}

func (p *Pipeline) sleepStage() {
	if p.stageDelay > 0 {
		time.Sleep(p.stageDelay)
	}
}

func (p *Pipeline) run(id string, req Request) {
	// Stage 1: Reading / Intake
	p.updateStage(id, "reading", model.T{EN: "Reading source input...", HI: "रेसिपी का इनपुट पढ़ रहे हैं..."})
	rawText, sourceNote, sourceCredit, fail := p.intake(req)
	p.sleepStage()
	if fail != nil {
		p.failJobT(id, *fail)
		return
	}

	// Stage 2: Structuring (user JSON bridge, user BYOK, allowlisted local CLI, server LLM, or smart local parser)
	p.updateStage(id, "structuring", model.T{EN: "Structuring ingredients and steps...", HI: "सामग्री और स्टेप्स व्यवस्थित कर रहे हैं..."})
	var recipe model.Recipe
	var flags []model.ImportFlag
	modelUsed := "phodni-smart-parser-v1 (prototype)"
	costUSD := 0.0

	overrideMode := ""
	if req.LLM != nil {
		overrideMode = strings.ToLower(strings.TrimSpace(req.LLM.Mode))
	}
	if req.SourceType == "json" {
		overrideMode = "json"
	}

	switch overrideMode {
	case "json":
		parsed, pFlags, err := p.parseStructuredRecipeJSON(rawText)
		if err != nil {
			p.failJob(id, fmt.Sprintf("Could not parse pasted JSON: %v", err))
			return
		}
		recipe = parsed
		flags = pFlags
		modelUsed = "user-cli-json-bridge"
	case "byok":
		if req.LLM == nil || strings.TrimSpace(req.LLM.APIKey) == "" {
			p.failJob(id, "BYOK mode selected, but no API key was provided in request headers.")
			return
		}
		parsed, pFlags, used, cost, err := p.callLLMWithKey(req.LLM.Provider, req.LLM.APIKey, req.LLM.Model, req.LLM.BaseURL, rawText, req)
		if err != nil {
			p.failJob(id, fmt.Sprintf("BYOK %s request failed: %v", req.LLM.Provider, err))
			return
		}
		recipe = parsed
		flags = pFlags
		modelUsed = "byok:" + used
		costUSD = cost
	case "cli":
		cliName := ""
		if req.LLM != nil {
			cliName = strings.TrimSpace(req.LLM.CLI)
		}
		parsed, pFlags, used, err := p.runLocalCLI(cliName, rawText)
		if err != nil {
			p.failJob(id, err.Error())
			return
		}
		recipe = parsed
		flags = pFlags
		modelUsed = "local-cli:" + used
	default:
		provider := ""
		key := ""
		modelName := ""
		pref := "auto"
		if req.RuntimeAI != nil {
			if p := strings.ToLower(strings.TrimSpace(req.RuntimeAI.DefaultProvider)); p != "" {
				pref = p
			}
		}
		switch pref {
		case "deterministic":
			// Admin forced deterministic local parser for default server imports.
		case "gemini":
			if p.geminiKey != "" {
				provider = "gemini"
				key = p.geminiKey
				if req.RuntimeAI != nil {
					modelName = req.RuntimeAI.GeminiModel
				}
			}
		case "anthropic":
			if p.anthropicKey != "" {
				provider = "anthropic"
				key = p.anthropicKey
				if req.RuntimeAI != nil {
					modelName = req.RuntimeAI.AnthropicModel
				}
			}
		default: // "auto"
			if ok, detected := p.LLMConfigured(); ok {
				provider = detected
				if detected == "anthropic" {
					key = p.anthropicKey
					if req.RuntimeAI != nil {
						modelName = req.RuntimeAI.AnthropicModel
					}
				} else {
					key = p.geminiKey
					if req.RuntimeAI != nil {
						modelName = req.RuntimeAI.GeminiModel
					}
				}
			}
		}
		if provider != "" && key != "" {
			if llmRec, llmFlags, used, cost, err := p.callLLMWithKey(provider, key, modelName, "", rawText, req); err == nil {
				recipe = llmRec
				flags = llmFlags
				modelUsed = used
				costUSD = cost
			} else {
				recipe, flags = p.parseDeterministic(rawText, req)
				sourceNote = strings.TrimSpace(sourceNote + " (Live LLM unavailable, fell back to local parser: " + err.Error() + ")")
			}
		} else {
			recipe, flags = p.parseDeterministic(rawText, req)
		}
	}

	if req.AuthorName != "" {
		recipe.Author = req.AuthorName
	}
	if recipe.Author == "" {
		recipe.Author = "Community cook"
	}
	if sourceCredit != "" {
		recipe.SourceCredit = sourceCredit
	}
	if req.PhotoDataURL != "" && strings.HasPrefix(req.PhotoDataURL, "data:image/") {
		recipe.PhotoDataURL = req.PhotoDataURL
	}
	p.sleepStage()

	// Stage 3: Ingredient matching + nutrition + food safety + duplicate checks (ALWAYS in Go code)
	p.updateStage(id, "nutrition", model.T{EN: "Matching ingredients & calculating nutrition...", HI: "सामग्री मिलाकर पोषण निकाल रहे हैं..."})
	ingMap := p.store.IngredientMap()
	nutr := nutrition.Calculate(recipe, ingMap)
	diet := nutrition.DietOf(recipe, ingMap)
	safetyWarnings := checkSafety(recipe, rawText)
	duplicates := findDuplicates(recipe, p.store.ListPublishedRecipes(true), ingMap)
	if len(duplicates) > 0 {
		flags = append(flags, model.ImportFlag{
			Field:       "duplicate",
			Original:    recipe.Title.EN,
			Interpreted: fmt.Sprintf("Looks like %s by %s", duplicates[0].Title.EN, duplicates[0].Author),
			Reason:      "Possible duplicate recipe detected; consider adding a variation or tip.",
			Severity:    "info",
		})
	}
	if flags == nil {
		flags = []model.ImportFlag{}
	}
	if safetyWarnings == nil {
		safetyWarnings = []model.SafetyWarning{}
	}
	if duplicates == nil {
		duplicates = []model.DuplicateMatch{}
	}
	if recipe.Meal == nil {
		recipe.Meal = []string{}
	}
	if recipe.Tags == nil {
		recipe.Tags = []string{}
	}
	if recipe.Keywords == nil {
		recipe.Keywords = []string{}
	}
	if recipe.Utensils == nil {
		recipe.Utensils = []model.T{}
	}
	if recipe.BeforeYouStart == nil {
		recipe.BeforeYouStart = []model.T{}
	}
	if recipe.Groups == nil {
		recipe.Groups = []model.IngredientGroup{}
	}
	if recipe.Steps == nil {
		recipe.Steps = []model.Step{}
	}
	p.sleepStage()

	// Stage 4: Bilingual check / translation marker
	p.updateStage(id, "translating", model.T{EN: "Preparing English & Hindi preview...", HI: "अंग्रेज़ी और हिंदी प्रीव्यू तैयार कर रहे हैं..."})
	recipe.AutoTranslated = true
	p.sleepStage()

	now := time.Now().UTC()
	job, _ := p.store.GetImportJob(id)
	job.Stage = "done"
	job.StageMessage = model.T{EN: "Ready to review!", HI: "जाँच के लिए तैयार!"}
	job.Recipe = &recipe
	job.Nutrition = &nutr
	job.Diet = &diet
	job.Flags = flags
	job.Duplicates = duplicates
	job.SafetyWarnings = safetyWarnings
	job.ModelUsed = modelUsed
	job.CostUSD = costUSD
	job.Note = sourceNote
	job.CompletedAt = &now
	p.store.SaveImportJob(job)

	if (req.SourceType == "website" || req.SourceType == "video") && req.URL != "" {
		p.store.CacheURL(req.URL, job.ID)
	}
}

// Messages shown when an import can't read its source. Imports never fall back to a
// built-in sample recipe: people must always get their own recipe or a clear reason.
var (
	msgNeedText = model.T{
		EN: "Paste or type a recipe first.",
		HI: "पहले कोई रेसिपी पेस्ट करें या लिखें।",
	}
	msgPhotoUnavailable = model.T{
		EN: `Reading recipes from photos isn't switched on yet. Choose "Paste text" and type the recipe from the photo instead.`,
		HI: `फ़ोटो से रेसिपी पढ़ना अभी चालू नहीं है। "टेक्स्ट पेस्ट करें" चुनें और फ़ोटो वाली रेसिपी टाइप करें।`,
	}
	msgNeedLinkOrText = model.T{
		EN: "Add a recipe link, or paste the recipe text in the box below.",
		HI: "रेसिपी का लिंक डालें, या नीचे दिए बॉक्स में रेसिपी का टेक्स्ट पेस्ट करें।",
	}
	msgWebsiteNoRecipe = model.T{
		EN: "We couldn't find a recipe on that page. Paste the recipe text in the box below and try again.",
		HI: "उस पेज पर हमें रेसिपी नहीं मिली। नीचे दिए बॉक्स में रेसिपी का टेक्स्ट पेस्ट करके फिर से कोशिश करें।",
	}
	msgVideoUnavailable = model.T{
		EN: "We can't read videos yet. Paste the video's description or the recipe in the box below.",
		HI: "हम अभी वीडियो नहीं पढ़ पाते। नीचे दिए बॉक्स में वीडियो का विवरण या रेसिपी पेस्ट करें।",
	}
	msgInstagram = model.T{
		EN: "We don't read Instagram posts. Paste the reel's caption in the box below.",
		HI: "हम इंस्टाग्राम पोस्ट नहीं पढ़ते। नीचे दिए बॉक्स में रील का कैप्शन पेस्ट करें।",
	}
)

// intake turns the request into recipe text. When the source can't be read it
// returns fail, a message for the person, instead of any text.
func (p *Pipeline) intake(req Request) (text, note, credit string, fail *model.T) {
	pasted := strings.TrimSpace(req.RawText)
	switch req.SourceType {
	case "photo":
		// Photos are kept as the recipe's picture, but reading text from them (OCR)
		// isn't wired to an AI model yet. Typed text alongside a photo still works.
		if pasted != "" {
			return req.RawText, "Typed from an uploaded photo.", "", nil
		}
		return "", "", "", &msgPhotoUnavailable
	case "website":
		if req.URL != "" {
			if extracted, ok := p.fetchWebsiteRecipe(req.URL); ok {
				return extracted, "Fetched recipe markup from website link.", req.URL, nil
			}
		}
		if pasted != "" {
			return req.RawText, "Used pasted text.", req.URL, nil
		}
		if req.URL == "" {
			return "", "", "", &msgNeedLinkOrText
		}
		return "", "", "", &msgWebsiteNoRecipe
	case "video":
		if pasted != "" {
			if strings.Contains(strings.ToLower(req.URL), "instagram") {
				return req.RawText, "Parsed pasted Instagram caption (we never scrape Instagram).", req.URL, nil
			}
			return req.RawText, "Parsed pasted video description.", req.URL, nil
		}
		if strings.Contains(strings.ToLower(req.URL), "instagram") {
			return "", "", "", &msgInstagram
		}
		return "", "", "", &msgVideoUnavailable
	default:
		if pasted == "" {
			return "", "", "", &msgNeedText
		}
		return req.RawText, "", "", nil
	}
}

var jsonLDScriptRe = regexp.MustCompile(`(?is)<script[^>]*type=["']application/ld\+json["'][^>]*>(.*?)</script>`)

func (p *Pipeline) fetchWebsiteRecipe(rawURL string) (string, bool) {
	if netguard.CheckURL(rawURL) != nil {
		return "", false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return "", false
	}
	req.Header.Set("User-Agent", "PhodniDiariesBot/0.1 (+https://phodnidiaries.local)")
	resp, err := p.userURLClient.Do(req)
	if err != nil || resp.StatusCode != http.StatusOK {
		if resp != nil {
			_ = resp.Body.Close()
		}
		return "", false
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
	if err != nil {
		return "", false
	}
	matches := jsonLDScriptRe.FindAllSubmatch(body, -1)
	for _, m := range matches {
		if bytes.Contains(bytes.ToLower(m[1]), []byte(`"recipe"`)) {
			var obj map[string]any
			if err := json.Unmarshal(bytes.TrimSpace(m[1]), &obj); err == nil {
				if name, ok := obj["name"].(string); ok {
					var lines []string
					lines = append(lines, name)
					if ings, ok := obj["recipeIngredient"].([]any); ok {
						lines = append(lines, "Ingredients:")
						for _, v := range ings {
							if s, ok := v.(string); ok {
								lines = append(lines, "- "+s)
							}
						}
					}
					if insts, ok := obj["recipeInstructions"].([]any); ok {
						lines = append(lines, "Steps:")
						for _, v := range insts {
							switch t := v.(type) {
							case string:
								lines = append(lines, t)
							case map[string]any:
								if txt, ok := t["text"].(string); ok {
									lines = append(lines, txt)
								}
							}
						}
					}
					return strings.Join(lines, "\n"), true
				}
			}
		}
	}
	return "", false
}

// failJobT fails a job with a message in both languages (shown to the person as is).
func (p *Pipeline) failJobT(id string, msg model.T) {
	job, ok := p.store.GetImportJob(id)
	if !ok {
		return
	}
	job.Stage = "error"
	job.Error = msg.EN
	job.StageMessage = msg
	p.store.SaveImportJob(job)
}

func (p *Pipeline) failJob(id, msg string) {
	job, ok := p.store.GetImportJob(id)
	if !ok {
		return
	}
	job.Stage = "error"
	job.Error = msg
	job.StageMessage = model.T{EN: "Import failed", HI: "इम्पोर्ट पूरा नहीं हो सका"}
	p.store.SaveImportJob(job)
}

// BuildStructuringPrompt returns the exact JSON structuring prompt shared by API calls, local CLIs, and the Copy-Prompt UI.
func BuildStructuringPrompt(rawText string) string {
	return fmt.Sprintf(`Convert this recipe into STRICT JSON ONLY (no markdown prose) matching {"title":{"en":"","hi":""},"description":{"en":"","hi":""},"region":{"en":"Indian Home Cooking","hi":"भारतीय घरेलू रसोई"},"baseServings":2,"prepMin":10,"cookMin":15,"difficulty":1,"utensils":[{"en":"","hi":""}],"beforeYouStart":[{"en":"","hi":""}],"groups":[{"name":{"en":"Ingredients","hi":"सामग्री"},"items":[{"rawName":"","qty":1,"unit":"tsp","flagged":false}]}],"steps":[{"text":{"en":"","hi":""},"look":{"en":"","hi":""},"fixes":[{"en":"","hi":""}],"timerSec":0}]}. Keep all quantities faithful; flag vague amounts (flagged:true). Recipe:\n%s`, rawText)
}

func isAllowedCLI(name string) bool {
	for _, a := range allowedCLIs {
		if a == name {
			return true
		}
	}
	return false
}

// BuildCLIArgs returns the non-interactive CLI flags for each supported subscription CLI.
func BuildCLIArgs(cliName, prompt string) []string {
	switch cliName {
	case "claude":
		// Recipe text is untrusted: run with no built-in tools and no MCP servers, so text
		// on a web page can't make the CLI read files or run commands on this machine.
		return []string{"-p", prompt, "--output-format", "text", "--tools", "", "--strict-mcp-config"}
	case "codex":
		return []string{"exec", prompt}
	case "cursor-agent":
		return []string{"--print", "--output-format", "text", prompt}
	case "gemini", "agy", "grok":
		return []string{"-p", prompt}
	default:
		return []string{"-p", prompt}
	}
}

// RunSubscriptionCLI invokes an allowlisted local subscription CLI in non-interactive mode and returns raw stdout.
func RunSubscriptionCLI(ctx context.Context, cliName, rawText string) (string, error) {
	if !isAllowedCLI(cliName) {
		return "", fmt.Errorf("CLI %q is not in allowlist (%s)", cliName, strings.Join(allowedCLIs, ", "))
	}
	binPath, err := exec.LookPath(cliName)
	if err != nil {
		return "", fmt.Errorf("CLI %q not found on PATH", cliName)
	}
	args := BuildCLIArgs(cliName, BuildStructuringPrompt(rawText))
	// Run in an empty temporary folder with only the environment a CLI needs to find
	// its own sign-in: no DATABASE_URL, API keys or other server secrets.
	workDir, err := os.MkdirTemp("", "phodni-cli-*")
	if err != nil {
		return "", fmt.Errorf("local CLI %s: %w", cliName, err)
	}
	defer os.RemoveAll(workDir)
	cmd := exec.CommandContext(ctx, binPath, args...)
	cmd.Dir = workDir
	cmd.Env = cliEnv()
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		detail := strings.TrimSpace(stderr.String())
		if detail != "" {
			if len(detail) > 280 {
				detail = detail[:280]
			}
			return "", fmt.Errorf("local CLI %s failed: %s", cliName, detail)
		}
		return "", fmt.Errorf("local CLI %s failed: %v", cliName, err)
	}
	return stdout.String(), nil
}

// cliEnv is the minimal environment passed to local CLIs.
func cliEnv() []string {
	keep := []string{"PATH", "HOME", "USER", "LOGNAME", "LANG", "LC_ALL", "TERM", "TMPDIR",
		"XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME"}
	env := []string{"NO_COLOR=1", "CI=1"}
	for _, k := range keep {
		if v, ok := os.LookupEnv(k); ok {
			env = append(env, k+"="+v)
		}
	}
	return env
}

func (p *Pipeline) runLocalCLI(cliName, rawText string) (model.Recipe, []model.ImportFlag, string, error) {
	if !p.enableLocalCLI {
		return model.Recipe{}, nil, "", fmt.Errorf("local CLI mode is disabled on this server (set ENABLE_LOCAL_CLI=true for localhost use, or use BYOK / My AI Subscription / local bridge)")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	out, err := RunSubscriptionCLI(ctx, cliName, rawText)
	if err != nil {
		return model.Recipe{}, nil, cliName, err
	}
	parsed, flags, err := p.parseStructuredRecipeJSON(out)
	return parsed, flags, cliName, err
}

// callLLMWithKey supports Anthropic, Gemini, OpenAI, xAI Grok, and custom OpenAI-compatible endpoints.
// apiKey is NEVER logged or persisted.
func (p *Pipeline) callLLMWithKey(provider, apiKey, modelName, baseURL, rawText string, req Request) (model.Recipe, []model.ImportFlag, string, float64, error) {
	provider = strings.ToLower(strings.TrimSpace(provider))
	prompt := BuildStructuringPrompt(rawText)

	var responseText string
	var modelUsed string
	var cost float64

	switch provider {
	case "anthropic":
		modelUsed = strings.TrimSpace(modelName)
		if modelUsed == "" {
			modelUsed = model.DefaultAnthropicModel
			cost = 0.0025
			if req.SourceType == "photo" {
				modelUsed = model.DefaultAnthropicPhotoModel
				cost = 0.012
			}
		}
		payload := map[string]any{
			"model":      modelUsed,
			"max_tokens": 1800,
			"messages":   []map[string]any{{"role": "user", "content": prompt}},
		}
		b, _ := json.Marshal(payload)
		hreq, err := http.NewRequest(http.MethodPost, "https://api.anthropic.com/v1/messages", bytes.NewReader(b))
		if err != nil {
			return model.Recipe{}, nil, modelUsed, cost, err
		}
		hreq.Header.Set("content-type", "application/json")
		hreq.Header.Set("x-api-key", apiKey)
		hreq.Header.Set("anthropic-version", "2023-06-01")
		resp, err := p.httpClient.Do(hreq)
		if err != nil {
			return model.Recipe{}, nil, modelUsed, cost, err
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return model.Recipe{}, nil, modelUsed, cost, fmt.Errorf("anthropic status %d", resp.StatusCode)
		}
		var out struct {
			Content []struct {
				Text string `json:"text"`
			} `json:"content"`
		}
		if err := json.NewDecoder(resp.Body).Decode(&out); err != nil || len(out.Content) == 0 {
			return model.Recipe{}, nil, modelUsed, cost, fmt.Errorf("invalid anthropic response")
		}
		responseText = out.Content[0].Text

	case "gemini":
		modelUsed = strings.TrimSpace(modelName)
		if modelUsed == "" {
			modelUsed = model.DefaultGeminiModel
			cost = 0.001
		}
		endpoint := fmt.Sprintf("https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent?key=%s", modelUsed, apiKey)
		payload := map[string]any{
			"contents": []map[string]any{{"parts": []map[string]any{{"text": prompt}}}},
		}
		b, _ := json.Marshal(payload)
		resp, err := p.httpClient.Post(endpoint, "application/json", bytes.NewReader(b))
		if err != nil {
			return model.Recipe{}, nil, modelUsed, cost, err
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return model.Recipe{}, nil, modelUsed, cost, fmt.Errorf("gemini status %d", resp.StatusCode)
		}
		var out struct {
			Candidates []struct {
				Content struct {
					Parts []struct {
						Text string `json:"text"`
					} `json:"parts"`
				} `json:"content"`
			} `json:"candidates"`
		}
		if err := json.NewDecoder(resp.Body).Decode(&out); err != nil || len(out.Candidates) == 0 || len(out.Candidates[0].Content.Parts) == 0 {
			return model.Recipe{}, nil, modelUsed, cost, fmt.Errorf("invalid gemini response")
		}
		responseText = out.Candidates[0].Content.Parts[0].Text

	case "openai", "grok", "custom":
		endpoint := strings.TrimRight(strings.TrimSpace(baseURL), "/")
		switch provider {
		case "openai":
			if endpoint == "" {
				endpoint = "https://api.openai.com/v1"
			}
			if strings.TrimSpace(modelName) == "" {
				modelUsed = model.DefaultOpenAIModel
				cost = 0.001
			} else {
				modelUsed = strings.TrimSpace(modelName)
			}
		case "grok":
			if endpoint == "" {
				endpoint = "https://api.x.ai/v1"
			}
			if strings.TrimSpace(modelName) == "" {
				modelUsed = model.DefaultGrokModel
				cost = 0.0015
			} else {
				modelUsed = strings.TrimSpace(modelName)
			}
		default:
			if endpoint == "" {
				return model.Recipe{}, nil, "custom", 0, fmt.Errorf("base URL is required for custom provider")
			}
			modelUsed = strings.TrimSpace(modelName)
			if modelUsed == "" {
				modelUsed = model.DefaultOpenAIModel
			}
		}
		if !strings.HasSuffix(endpoint, "/chat/completions") {
			endpoint += "/chat/completions"
		}
		payload := map[string]any{
			"model": modelUsed,
			"messages": []map[string]any{
				{"role": "user", "content": prompt},
			},
			"temperature": 0.1,
		}
		b, _ := json.Marshal(payload)
		hreq, err := http.NewRequest(http.MethodPost, endpoint, bytes.NewReader(b))
		if err != nil {
			return model.Recipe{}, nil, modelUsed, cost, err
		}
		hreq.Header.Set("Content-Type", "application/json")
		hreq.Header.Set("Authorization", "Bearer "+apiKey)
		// A user-supplied base URL goes through the guarded client so it can't reach internal addresses.
		client := p.httpClient
		if strings.TrimSpace(baseURL) != "" {
			if err := netguard.CheckURL(endpoint); err != nil {
				return model.Recipe{}, nil, modelUsed, cost, err
			}
			client = p.userURLClient
		}
		resp, err := client.Do(hreq)
		if err != nil {
			return model.Recipe{}, nil, modelUsed, cost, err
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return model.Recipe{}, nil, modelUsed, cost, fmt.Errorf("%s status %d", provider, resp.StatusCode)
		}
		var out struct {
			Choices []struct {
				Message struct {
					Content string `json:"content"`
				} `json:"message"`
			} `json:"choices"`
		}
		if err := json.NewDecoder(resp.Body).Decode(&out); err != nil || len(out.Choices) == 0 {
			return model.Recipe{}, nil, modelUsed, cost, fmt.Errorf("invalid %s response", provider)
		}
		responseText = out.Choices[0].Message.Content

	default:
		return model.Recipe{}, nil, provider, 0, fmt.Errorf("unsupported provider %q", provider)
	}

	parsed, flags, err := p.parseStructuredRecipeJSON(responseText)
	return parsed, flags, modelUsed, cost, err
}

func normalizeUnit(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "cup", "cups", "c":
		return "cup"
	case "tbsp", "tbs", "tablespoon", "tablespoons":
		return "tbsp"
	case "tsp", "teaspoon", "teaspoons":
		return "tsp"
	case "g", "gm", "gms", "gram", "grams":
		return "g"
	case "ml", "milliliter", "milliliters", "millilitre", "millilitres":
		return "ml"
	case "katori", "katoris":
		return "katori"
	case "pinch", "pinches":
		return "pinch"
	case "clove", "cloves":
		return "clove"
	case "inch", "inches":
		return "inch"
	case "leaf", "leaves", "sprig", "sprigs":
		return "leaves"
	case "piece", "pieces", "pc", "pcs", "medium", "large", "small", "whole", "no", "nos":
		return "piece"
	default:
		return "piece"
	}
}

func (p *Pipeline) parseStructuredRecipeJSON(responseText string) (model.Recipe, []model.ImportFlag, error) {
	start := strings.Index(responseText, "{")
	end := strings.LastIndex(responseText, "}")
	if start < 0 || end <= start {
		return model.Recipe{}, nil, fmt.Errorf("no json object found in response")
	}
	var parsed model.Recipe
	if err := json.Unmarshal([]byte(responseText[start:end+1]), &parsed); err != nil {
		return model.Recipe{}, nil, err
	}
	if parsed.BaseServings <= 0 {
		parsed.BaseServings = 2
	}
	if parsed.Difficulty < 1 || parsed.Difficulty > 3 {
		parsed.Difficulty = 1
	}
	if parsed.Art.Kind == "" {
		parsed.Art = inferArt(parsed.Title.EN)
	}
	if len(parsed.Meal) == 0 {
		parsed.Meal = inferMeals(parsed.Title.EN)
	}
	if parsed.Tags == nil {
		parsed.Tags = []string{}
	}
	if parsed.Keywords == nil {
		parsed.Keywords = []string{}
	}
	if parsed.Utensils == nil {
		parsed.Utensils = []model.T{}
	}
	if parsed.BeforeYouStart == nil {
		parsed.BeforeYouStart = []model.T{}
	}
	if parsed.Groups == nil {
		parsed.Groups = []model.IngredientGroup{}
	}
	if parsed.Steps == nil {
		parsed.Steps = []model.Step{}
	}
	// Match ingredients back against our canonical master list and normalize units.
	ings := p.store.Ingredients()
	flags := []model.ImportFlag{}
	for gi := range parsed.Groups {
		if parsed.Groups[gi].Items == nil {
			parsed.Groups[gi].Items = []model.RecipeItem{}
		}
		for ii := range parsed.Groups[gi].Items {
			it := &parsed.Groups[gi].Items[ii]
			it.Unit = normalizeUnit(it.Unit)
			match, ok := matchIngredient(it.RawName+" "+it.Ing, ings)
			if ok {
				it.Ing = match.ID
			} else {
				if it.Ing == "" {
					it.Ing = "unmatched-" + search.Normalise(it.RawName)
				}
				it.Flagged = true
				flags = append(flags, model.ImportFlag{
					Field:       fmt.Sprintf("groups.%d.items.%d", gi, ii),
					Original:    it.RawName,
					Interpreted: fmt.Sprintf("%v %s", it.Qty, it.Unit),
					Reason:      "Ingredient not yet in master list; nutrition may be incomplete.",
					Severity:    "warn",
				})
			}
		}
	}
	return parsed, flags, nil
}

var (
	servingsRe = regexp.MustCompile(`(?i)(?:serves?|servings?|for)\s*[:\-]?\s*(\d+)`)
	qtyUnitRe  = regexp.MustCompile(`(?i)^(\d+(?:\.\d+)?|\d+/\d+|[¼½¾])\s*(cups?|katoris?|tbsp|tablespoons?|tsp|teaspoons?|grams?|g|ml|pieces?|cloves?|inch|pinch|leaves|कटोरी|बड़ा चम्मच|छोटा चम्मच|चम्मच|ग्राम|कप)?\s+(.*)$`)
	timerMinRe = regexp.MustCompile(`(?i)(\d+)\s*(?:min|mins|minute|minutes|मिनट)`)
	timerSecRe = regexp.MustCompile(`(?i)(\d+)\s*(?:sec|secs|second|seconds|सेकंड)`)
	whistleRe  = regexp.MustCompile(`(?i)(\d+)\s*(?:whistle|whistles|सीटी|सीटियाँ)`)
	listNumRe  = regexp.MustCompile(`^\s*(?:[-*•]|\d+[.)])\s*`)
)

func parseFraction(s string) float64 {
	s = strings.TrimSpace(s)
	switch s {
	case "¼":
		return 0.25
	case "½":
		return 0.5
	case "¾":
		return 0.75
	}
	if strings.Contains(s, "/") {
		parts := strings.SplitN(s, "/", 2)
		n, e1 := strconv.ParseFloat(parts[0], 64)
		d, e2 := strconv.ParseFloat(parts[1], 64)
		if e1 == nil && e2 == nil && d != 0 {
			return n / d
		}
	}
	f, _ := strconv.ParseFloat(s, 64)
	return f
}

func normaliseUnit(raw string) string {
	u := strings.ToLower(strings.TrimSpace(raw))
	switch u {
	case "cup", "cups", "कप":
		return "cup"
	case "katori", "katoris", "कटोरी":
		return "katori"
	case "tbsp", "tablespoon", "tablespoons", "बड़ा चम्मच":
		return "tbsp"
	case "tsp", "teaspoon", "teaspoons", "छोटा चम्मच", "चम्मच":
		return "tsp"
	case "g", "gram", "grams", "ग्राम":
		return "g"
	case "ml":
		return "ml"
	case "clove", "cloves":
		return "clove"
	case "inch":
		return "inch"
	case "pinch":
		return "pinch"
	case "leaves":
		return "leaves"
	default:
		return "piece"
	}
}

func matchIngredient(raw string, ingredients []model.Ingredient) (model.Ingredient, bool) {
	norm := search.Normalise(raw)
	if norm == "" {
		return model.Ingredient{}, false
	}
	bestScore := 0
	var best model.Ingredient
	for _, ing := range ingredients {
		candidates := append([]string{ing.ID, ing.Name.EN, ing.Name.HI}, ing.Aliases...)
		for _, c := range candidates {
			cn := search.Normalise(c)
			if cn == "" {
				continue
			}
			score := 0
			if norm == cn {
				score = 100 + len(cn)
			} else if len(cn) >= 3 && strings.Contains(norm, cn) {
				score = 50 + len(cn)
			} else if len(norm) >= 3 && strings.Contains(cn, norm) {
				score = 20 + len(norm)
			}
			if score > bestScore {
				bestScore = score
				best = ing
			}
		}
	}
	return best, bestScore >= 20
}

func (p *Pipeline) parseDeterministic(rawText string, req Request) (model.Recipe, []model.ImportFlag) {
	lines := strings.Split(strings.ReplaceAll(rawText, "\r\n", "\n"), "\n")
	ings := p.store.Ingredients()

	var titleRaw string
	servings := 2
	section := "unknown"
	var ingLines []string
	var stepLines []string

	for _, line := range lines {
		l := strings.TrimSpace(line)
		if l == "" {
			continue
		}
		lower := strings.ToLower(l)
		if m := servingsRe.FindStringSubmatch(l); m != nil {
			if n, err := strconv.Atoi(m[1]); err == nil && n > 0 && n <= 20 {
				servings = n
			}
			if strings.HasPrefix(lower, "serv") {
				continue
			}
		}
		if strings.HasPrefix(lower, "ingredient") || strings.Contains(l, "सामग्री") {
			section = "ing"
			continue
		}
		if strings.HasPrefix(lower, "step") || strings.HasPrefix(lower, "method") || strings.HasPrefix(lower, "instruction") || strings.Contains(l, "विधि") {
			section = "step"
			continue
		}
		if titleRaw == "" {
			titleRaw = listNumRe.ReplaceAllString(l, "")
			continue
		}
		switch section {
		case "ing":
			ingLines = append(ingLines, listNumRe.ReplaceAllString(l, ""))
		case "step":
			stepLines = append(stepLines, listNumRe.ReplaceAllString(l, ""))
		default:
			if qtyUnitRe.MatchString(listNumRe.ReplaceAllString(l, "")) || strings.Contains(lower, "to taste") || strings.Contains(lower, "some ") {
				ingLines = append(ingLines, listNumRe.ReplaceAllString(l, ""))
			} else {
				stepLines = append(stepLines, listNumRe.ReplaceAllString(l, ""))
			}
		}
	}

	if titleRaw == "" {
		titleRaw = "Home-style Recipe"
	}

	var items []model.RecipeItem
	var flags []model.ImportFlag
	for idx, rawLine := range ingLines {
		lower := strings.ToLower(rawLine)
		var qty float64 = 1
		unit := "tsp"
		namePart := rawLine
		flagged := false
		flagReason := ""
		toTaste := false

		if strings.Contains(lower, "some oil") || strings.Contains(lower, "oil as needed") || strings.Contains(rawLine, "थोड़ा तेल") {
			qty = 2
			unit = "tbsp"
			namePart = "oil"
			flagged = true
			flagReason = fmt.Sprintf("'%s' read as 2 tbsp oil — tap to adjust.", rawLine)
		} else if strings.Contains(lower, "some ghee") || strings.Contains(lower, "ghee as needed") {
			qty = 1
			unit = "tbsp"
			namePart = "ghee"
			flagged = true
			flagReason = fmt.Sprintf("'%s' read as 1 tbsp ghee — tap to adjust.", rawLine)
		} else if strings.Contains(lower, "salt to taste") || strings.Contains(rawLine, "नमक स्वादानुसार") {
			qty = 1
			unit = "tsp"
			namePart = "salt"
			toTaste = true
			flagged = true
			flagReason = fmt.Sprintf("'%s' set to default 1 tsp salt so sodium is counted.", rawLine)
		} else if strings.Contains(lower, "a pinch") || strings.Contains(lower, "pinch of") || strings.Contains(rawLine, "चुटकी") {
			qty = 1
			unit = "pinch"
			namePart = strings.TrimSpace(strings.ReplaceAll(strings.ReplaceAll(lower, "a pinch of", ""), "pinch of", ""))
			flagged = true
			flagReason = fmt.Sprintf("'%s' read as 1 pinch (0.3 g).", rawLine)
		} else if m := qtyUnitRe.FindStringSubmatch(rawLine); m != nil {
			qty = parseFraction(m[1])
			if qty <= 0 {
				qty = 1
			}
			if m[2] != "" {
				unit = normaliseUnit(m[2])
			} else {
				unit = "piece"
			}
			namePart = strings.TrimSpace(m[3])
		} else {
			flagged = true
			flagReason = fmt.Sprintf("Couldn't find an exact quantity in '%s'; defaulted to 1 tsp.", rawLine)
		}

		// Strip parenthetical or comma prep notes for matching
		matchTarget := strings.Split(strings.Split(namePart, ",")[0], "(")[0]
		matched, ok := matchIngredient(matchTarget, ings)
		ingID := ""
		if ok {
			ingID = matched.ID
		} else {
			ingID = "unmatched-" + search.Normalise(matchTarget)
			flagged = true
			flagReason = fmt.Sprintf("'%s' is not yet in the ingredient master list — nutrition checks will mark it pending.", rawLine)
		}

		item := model.RecipeItem{
			Ing:     ingID,
			RawName: rawLine,
			Qty:     qty,
			Unit:    unit,
			ToTaste: toTaste,
			Flagged: flagged,
		}
		items = append(items, item)

		if flagged {
			flags = append(flags, model.ImportFlag{
				Field:       fmt.Sprintf("groups.0.items.%d", idx),
				Original:    rawLine,
				Interpreted: fmt.Sprintf("%g %s %s", qty, unit, namePart),
				Reason:      flagReason,
				Severity:    "warn",
			})
		}
	}

	// Build beginner-friendly steps with auto-detected timers, whistles, terms, cues & fixes.
	glossary := p.store.Glossary()
	var steps []model.Step
	cookMin := 0
	for i, s := range stepLines {
		lower := strings.ToLower(s)
		step := model.Step{
			Text: model.T{
				EN: s,
				HI: autoTranslateHint(s),
			},
		}
		if m := timerMinRe.FindStringSubmatch(s); m != nil {
			if mins, err := strconv.Atoi(m[1]); err == nil && mins > 0 {
				sec := mins * 60
				step.TimerSec = &sec
				cookMin += mins
			}
		} else if m := timerSecRe.FindStringSubmatch(s); m != nil {
			if secs, err := strconv.Atoi(m[1]); err == nil && secs > 0 {
				step.TimerSec = &secs
			}
		}
		if m := whistleRe.FindStringSubmatch(s); m != nil {
			if w, err := strconv.Atoi(m[1]); err == nil && w > 0 {
				step.Whistles = &w
				cookMin += w * 4
			}
		}
		for _, g := range glossary {
			if strings.Contains(lower, g.ID) {
				step.Terms = append(step.Terms, g.ID)
			}
		}
		switch {
		case strings.Contains(lower, "onion"):
			step.Look = &model.T{
				EN: "Onions should turn soft and translucent (slightly glossy) at the edges.",
				HI: "प्याज़ के किनारे नरम और हल्के पारदर्शी दिखने चाहिए।",
			}
			step.Fixes = []model.T{{
				EN: "If onions brown too quickly, lower heat and add 1 tbsp water.",
				HI: "अगर प्याज़ जल्दी भूरा होने लगे, तो आँच धीमी करें और 1 बड़ा चम्मच पानी डालें।",
			}}
		case strings.Contains(lower, "tomato"):
			step.Look = &model.T{
				EN: "Tomatoes soften into a thick masala with a little oil glistening at the edges.",
				HI: "टमाटर गलकर गाढ़ा मसाला बन जाएँगे और किनारों पर हल्का तेल दिखेगा।",
			}
			step.Fixes = []model.T{{
				EN: "If sticking to the pan, splash 2 tbsp warm water and scrape the bottom.",
				HI: "अगर पैन में चिपक रहा हो, तो 2 बड़े चम्मच गरम पानी डालकर तले से छुड़ाएँ।",
			}}
		case strings.Contains(lower, "boil") || strings.Contains(lower, "simmer"):
			step.Look = &model.T{
				EN: "Gentle bubbles rising steadily across the surface without boiling over.",
				HI: "सतह पर धीरे-धीरे छोटे बुलबुले उठते रहें, उबाल बाहर न आए।",
			}
		case strings.Contains(lower, "splutter") || strings.Contains(lower, "cumin") || strings.Contains(lower, "jeera") || strings.Contains(lower, "mustard"):
			step.Look = &model.T{
				EN: "Seeds pop gently and smell aromatic — golden, never dark black.",
				HI: "बीज हल्के चटकें और खुशबू आने लगे — सुनहरे हों, काले न हों।",
			}
		}
		if strings.Contains(lower, "pressure cooker") || step.Whistles != nil {
			step.Safety = &model.T{
				EN: "Wait until all pressure releases naturally before opening the cooker lid.",
				HI: "ढक्कन खोलने से पहले कुकर का प्रेशर अपने आप पूरा निकलने दें।",
			}
		}
		if i == 0 && len(steps) == 0 && step.Look == nil {
			step.Look = &model.T{
				EN: "Everything should be prepped and warmed gently before spices go in.",
				HI: "मसाले डालने से पहले बर्तन और तेल हल्के गरम होने चाहिए।",
			}
		}
		steps = append(steps, step)
	}

	if len(steps) == 0 {
		steps = []model.Step{{
			Text: model.T{EN: "Combine ingredients and cook on medium heat until aromatic.", HI: "सामग्री मिलाकर मध्यम आँच पर खुशबू आने तक पकाएँ।"},
		}}
	}
	if cookMin < 5 {
		cookMin = 15
	}

	titleHI := translateTitleSimple(titleRaw)
	recipe := model.Recipe{
		Slug: "",
		Title: model.T{
			EN: titleRaw,
			HI: titleHI,
		},
		Description: model.T{
			EN: fmt.Sprintf("Home-style %s prepared step by step with calculated nutrition per person.", titleRaw),
			HI: fmt.Sprintf("घर जैसा %s — आसान स्टेप्स और प्रति व्यक्ति पोषण जानकारी के साथ।", titleHI),
		},
		Region: model.T{
			EN: "Indian Home Cooking",
			HI: "भारतीय घरेलू रसोई",
		},
		Meal:         inferMeals(titleRaw),
		Difficulty:   1,
		PrepMin:      10,
		CookMin:      cookMin,
		BaseServings: servings,
		Author:       req.AuthorName,
		Art:          inferArt(titleRaw),
		Utensils: []model.T{
			{EN: "Kadhai or medium pan", HI: "कड़ाही या मध्यम पैन"},
			{EN: "Measuring spoons and katori", HI: "नापने वाले चम्मच और कटोरी"},
		},
		BeforeYouStart: []model.T{
			{EN: "Measure and keep all ingredients within reach before turning on the stove.", HI: "गैस जलाने से पहले सभी सामग्री नापकर पास रख लें।"},
			{EN: "Chop fresh vegetables evenly so they cook at the same pace.", HI: "सब्ज़ियाँ एक जैसी काटें ताकि बराबर पकें।"},
		},
		Groups: []model.IngredientGroup{
			{
				Name:  model.T{EN: "Main ingredients", HI: "मुख्य सामग्री"},
				Items: items,
			},
		},
		Steps:    steps,
		Tags:     []string{"community", "imported"},
		Keywords: []string{strings.ToLower(titleRaw)},
	}
	return recipe, flags
}

func translateTitleSimple(en string) string {
	lower := strings.ToLower(en)
	repl := [][2]string{
		{"dal tadka", "दाल तड़का"},
		{"rajma", "राजमा"},
		{"chana", "चना"},
		{"paneer", "पनीर"},
		{"bhurji", "भुर्जी"},
		{"poha", "पोहा"},
		{"chicken", "चिकन"},
		{"curry", "करी"},
		{"rice", "चावल"},
		{"khichdi", "खिचड़ी"},
		{"omelette", "ऑमलेट"},
		{"masala", "मसाला"},
		{"aloo", "आलू"},
		{"dal", "दाल"},
	}
	out := en
	changed := false
	for _, pair := range repl {
		if strings.Contains(lower, pair[0]) {
			out = regexp.MustCompile(`(?i)`+regexp.QuoteMeta(pair[0])).ReplaceAllString(out, pair[1])
			changed = true
		}
	}
	if !changed {
		return en + " (हिंदी अनुवाद जाँच के लिए)"
	}
	return out
}

func autoTranslateHint(en string) string {
	if strings.ContainsAny(en, "\u0900\u097f") {
		return en
	}
	return "ऑटो-अनुवाद: " + en
}

func inferMeals(title string) []string {
	l := strings.ToLower(title)
	if strings.Contains(l, "poha") || strings.Contains(l, "upma") || strings.Contains(l, "omelette") || strings.Contains(l, "paratha") {
		return []string{"breakfast"}
	}
	return []string{"lunch", "dinner"}
}

func inferArt(title string) model.DishArt {
	l := strings.ToLower(title)
	switch {
	case strings.Contains(l, "dal") || strings.Contains(l, "khichdi"):
		return model.DishArt{Kind: "bowl", Color: "#e3a018", Accent: "#b33a2b"}
	case strings.Contains(l, "rajma") || strings.Contains(l, "chicken"):
		return model.DishArt{Kind: "bowl", Color: "#a13a26", Accent: "#e3a018"}
	case strings.Contains(l, "poha") || strings.Contains(l, "rice"):
		return model.DishArt{Kind: "plate", Color: "#f0c14b", Accent: "#3e7b3a"}
	case strings.Contains(l, "omelette") || strings.Contains(l, "bhurji"):
		return model.DishArt{Kind: "pan", Color: "#f5d76e", Accent: "#b33a2b"}
	default:
		return model.DishArt{Kind: "bowl", Color: "#d89c3a", Accent: "#3e7b3a"}
	}
}

// checkSafety applies deterministic food-safety rules from the product spec.
func checkSafety(r model.Recipe, rawText string) []model.SafetyWarning {
	var warnings []model.SafetyWarning
	combined := strings.ToLower(rawText + " " + r.Title.EN)
	for _, s := range r.Steps {
		combined += " " + strings.ToLower(s.Text.EN)
	}
	ingIDs := make(map[string]bool)
	for _, g := range r.Groups {
		for _, it := range g.Items {
			ingIDs[it.Ing] = true
		}
	}

	if ingIDs["chicken"] || strings.Contains(combined, "chicken") {
		warnings = append(warnings, model.SafetyWarning{
			Code: "COOK_POULTRY_THROUGH",
			Message: model.T{
				EN: "Chicken must be cooked completely through (no pink inside; 74°C internal temperature).",
				HI: "चिकन अंदर तक पूरी तरह पका होना चाहिए (अंदर गुलाबी न रहे)।",
			},
		})
	}
	if ingIDs["egg"] || strings.Contains(combined, "egg") {
		warnings = append(warnings, model.SafetyWarning{
			Code: "COOK_EGG_THROUGH",
			Message: model.T{
				EN: "Cook eggs until both white and yolk are fully set for beginner food safety.",
				HI: "सुरक्षा के लिए अंडे की सफ़ेदी और जर्दी पूरी तरह जमने तक पकाएँ।",
			},
		})
	}
	if ingIDs["rajma"] || strings.Contains(combined, "rajma") || strings.Contains(combined, "kidney bean") {
		warnings = append(warnings, model.SafetyWarning{
			Code: "BOIL_RAJMA_HARD",
			Message: model.T{
				EN: "Rajma must be soaked and boiled hard for at least 10 minutes (or pressure cooked) to destroy natural toxins.",
				HI: "राजमा को भिगोकर कम से कम 10 मिनट तेज़ उबालें या प्रेशर कुकर में पकाएँ ताकि प्राकृतिक टॉक्सिन खत्म हों।",
			},
		})
	}
	if strings.Contains(combined, "pressure cooker") || strings.Contains(combined, "whistle") {
		warnings = append(warnings, model.SafetyWarning{
			Code: "PRESSURE_COOKER_RELEASE",
			Message: model.T{
				EN: "Never force open a pressure cooker. Wait until all steam pressure drops naturally.",
				HI: "प्रेशर कुकर ज़बरदस्ती न खोलें। भाप का प्रेशर अपने आप पूरा खत्म होने दें।",
			},
		})
	}
	if strings.Contains(combined, "deep fry") || strings.Contains(combined, "deep-fry") {
		warnings = append(warnings, model.SafetyWarning{
			Code: "DEEP_FRY_CAUTION",
			Message: model.T{
				EN: "Deep-frying warning: keep pan handle turned inward and never add wet food or water to hot oil.",
				HI: "डीप-फ्राई चेतावनी: कड़ाही का हैंडल अंदर रखें और गरम तेल में गीली चीज़ या पानी कभी न डालें।",
			},
		})
	}
	if ingIDs["honey"] || strings.Contains(combined, "honey") {
		warnings = append(warnings, model.SafetyWarning{
			Code: "NO_HONEY_INFANTS",
			Message: model.T{
				EN: "Food safety: do not give honey to infants under 1 year old.",
				HI: "सुरक्षा चेतावनी: 1 साल से कम उम्र के शिशुओं को शहद न दें।",
			},
		})
	}
	return warnings
}

// findDuplicates compares imported title + main ingredients against published recipes.
func findDuplicates(r model.Recipe, existing []model.EnrichedRecipe, ingMap map[string]model.Ingredient) []model.DuplicateMatch {
	var matches []model.DuplicateMatch
	titleNorm := search.Normalise(r.Title.EN)
	main := search.MainIngredients(r, ingMap)
	mainSet := make(map[string]bool, len(main))
	for _, id := range main {
		mainSet[id] = true
	}

	for _, ex := range existing {
		exTitleNorm := search.Normalise(ex.Title.EN)
		titleMatch := titleNorm != "" && (strings.Contains(exTitleNorm, titleNorm) || strings.Contains(titleNorm, exTitleNorm))
		exMain := search.MainIngredients(ex.Recipe, ingMap)
		overlap := 0
		for _, id := range exMain {
			if mainSet[id] {
				overlap++
			}
		}
		denom := len(exMain)
		if len(main) > denom {
			denom = len(main)
		}
		ingSim := 0.0
		if denom > 0 {
			ingSim = float64(overlap) / float64(denom)
		}
		sim := ingSim
		if titleMatch {
			sim = 0.6 + 0.4*ingSim
		}
		if sim >= 0.5 {
			matches = append(matches, model.DuplicateMatch{
				Slug:       ex.Slug,
				Title:      ex.Title,
				Author:     ex.Author,
				Similarity: float64(int(sim*100)) / 100,
			})
		}
	}
	return matches
}

// ReviewChecks re-runs the food-safety and duplicate checks on a recipe being
// submitted, so decisions like auto-publishing never rely on what the browser sent.
func (p *Pipeline) ReviewChecks(r model.Recipe) ([]model.SafetyWarning, []model.DuplicateMatch) {
	return checkSafety(r, ""), findDuplicates(r, p.store.ListPublishedRecipes(true), p.store.IngredientMap())
}

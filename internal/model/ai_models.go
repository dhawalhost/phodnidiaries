package model

// Default AI models, used when neither the admin settings nor the person's own
// key settings name one. Providers retire models often: check these against each
// provider's deprecation page when upgrading.
//
// Checked December 2026:
//   - Anthropic: claude-haiku-5-5 (fast, cheap) and claude-sonnet-5-5 (photos)
//   - Google: gemini-2.0-flash was shut down on 1 June 2026; Google recommends
//     Gemini 3.5 Flash-Lite or 3.8 Flash for new projects
//   - OpenAI: GPT-4o mini shuts down on 14 January 2027; replacement gpt-6-luna
//   - xAI: grok-3 models were retired on 15 May 2026 and redirect to grok-4.3
const (
	DefaultAnthropicModel      = "claude-haiku-5-5"
	DefaultAnthropicPhotoModel = "claude-sonnet-5-5"
	DefaultGeminiModel         = "gemini-3.5-flash-lite"
	DefaultOpenAIModel         = "gpt-6-luna"
	DefaultGrokModel           = "grok-4.3"
)

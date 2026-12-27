-- Phodni Diaries: move saved AI settings off retired model names.
-- gemini-2.0-flash was shut down on 1 June 2026, and the Claude 3.5 models are retired.
-- Only the original defaults are replaced; a model an admin chose on purpose is kept.
UPDATE app_settings
SET value = jsonb_set(value, '{anthropicModel}', to_jsonb('claude-haiku-5-5'::text)), updated_at = now()
WHERE key = 'ai'
  AND coalesce(value->>'anthropicModel', '') IN ('', 'claude-3-5-haiku-latest', 'claude-3-5-sonnet-latest');

UPDATE app_settings
SET value = jsonb_set(value, '{geminiModel}', to_jsonb('gemini-3.5-flash-lite'::text)), updated_at = now()
WHERE key = 'ai'
  AND coalesce(value->>'geminiModel', '') IN ('', 'gemini-2.0-flash', 'gemini-1.5-flash');

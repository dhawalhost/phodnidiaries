package data

import "embed"

// FS embeds the seed ingredient master list, glossary, and seed recipes.
//
//go:embed ingredients.json glossary.json recipes/*.json
var FS embed.FS

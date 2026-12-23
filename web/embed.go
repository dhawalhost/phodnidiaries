package web

import "embed"

// DistFS embeds the compiled React + Vite production bundle.
//
//go:embed all:dist
var DistFS embed.FS

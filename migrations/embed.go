package migrations

import "embed"

// FS embeds SQL schema and seed migrations for `./phodni migrate`.
//
//go:embed *.sql
var FS embed.FS

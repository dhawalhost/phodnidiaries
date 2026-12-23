package main

import (
	"context"
	"errors"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/dhawalhost/phodnidiaries/internal/bridge"
	"github.com/dhawalhost/phodnidiaries/internal/importer"
	"github.com/dhawalhost/phodnidiaries/internal/server"
	"github.com/dhawalhost/phodnidiaries/internal/store"
	"github.com/dhawalhost/phodnidiaries/web"
)

func main() {
	// Standalone companion bridge: runs on user's laptop with ZERO database config needed.
	if len(os.Args) > 1 && os.Args[1] == "bridge" {
		if err := bridge.Run(os.Getenv("BRIDGE_PORT"), os.Getenv("BRIDGE_TOKEN")); err != nil {
			log.Fatalf("bridge failed: %v", err)
		}
		return
	}

	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		log.Fatal("DATABASE_URL is required (e.g. local docker-compose Postgres or Supabase Mumbai connection string). See .env.example")
	}

	ctx, cancelInit := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancelInit()

	pgStore, err := store.NewPostgres(ctx, dbURL)
	if err != nil {
		log.Fatalf("failed to connect to PostgreSQL: %v", err)
	}
	defer pgStore.Close()

	// CLI subcommand: `./bin/phodni migrate`
	if len(os.Args) > 1 && os.Args[1] == "migrate" {
		log.Println("Running embedded SQL migrations...")
		if err := store.RunMigrations(ctx, pgStore.Pool()); err != nil {
			log.Fatalf("migration failed: %v", err)
		}
		log.Println("Migrations complete.")
		return
	}

	// CLI subcommand: `./bin/phodni promote <email> <new|contributor|trusted|moderator|super_admin>`
	if len(os.Args) > 1 && os.Args[1] == "promote" {
		if len(os.Args) != 4 {
			log.Fatal("usage: phodni promote <email> <new|contributor|trusted|moderator|super_admin>")
		}
		u, err := pgStore.PromoteUser(os.Args[2], os.Args[3])
		if errors.Is(err, store.ErrNotFound) {
			log.Fatalf("promote failed: no account with email %q. Sign up in the app first, then run this again.", os.Args[2])
		}
		if err != nil {
			log.Fatalf("promote failed: %v", err)
		}
		log.Printf("Updated %s (%s) -> contributorLevel=%s", u.DisplayName, u.Email, u.ContributorLevel)
		return
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	pipeline := importer.New(pgStore)
	if ok, provider := pipeline.LLMConfigured(); ok {
		log.Printf("AI import: live LLM enabled (%s)", provider)
	} else {
		log.Println("AI import: using local deterministic parser (set ANTHROPIC_API_KEY or GEMINI_API_KEY for live LLM)")
	}

	// Zero-restart UI hot-swap: if WEB_DIST_DIR is set, serve directly from disk so swapping a symlink updates UI immediately.
	var distFS fs.FS
	if webDir := os.Getenv("WEB_DIST_DIR"); webDir != "" {
		info, err := os.Stat(webDir)
		if err != nil || !info.IsDir() {
			log.Fatalf("WEB_DIST_DIR=%q is not a readable directory: %v", webDir, err)
		}
		distFS = os.DirFS(webDir)
		log.Printf("UI bundle: serving from disk (WEB_DIST_DIR=%s) — swap directory/symlink for zero-restart updates", webDir)
	} else {
		sub, err := fs.Sub(web.DistFS, "dist")
		if err != nil {
			log.Fatalf("failed to load embedded frontend dist: %v", err)
		}
		distFS = sub
		log.Println("UI bundle: serving embedded go:embed web/dist")
	}

	handler := server.New(pgStore, pipeline, distFS)
	httpServer := &http.Server{
		Addr:              ":" + port,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	go func() {
		log.Printf("Phodni Diaries listening on http://localhost:%s", port)
		if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("server failed: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop

	ctxStop, cancelStop := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelStop()
	_ = httpServer.Shutdown(ctxStop)
	log.Println("Server stopped cleanly")
}

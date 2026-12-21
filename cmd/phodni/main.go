package main

import (
	"context"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/dhawalhost/phodnidiaries/internal/importer"
	"github.com/dhawalhost/phodnidiaries/internal/server"
	"github.com/dhawalhost/phodnidiaries/internal/store"
	"github.com/dhawalhost/phodnidiaries/web"
)

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	if dbURL := os.Getenv("DATABASE_URL"); dbURL == "" {
		log.Println("DATABASE_URL not set — running with embedded in-memory prototype store (see migrations/001_initial_schema.sql for MVP Postgres)")
	} else {
		log.Println("DATABASE_URL detected — Postgres adapter hooks are ready for MVP; using in-memory store for prototype build")
	}

	s, err := store.New()
	if err != nil {
		log.Fatalf("failed to initialize store: %v", err)
	}
	pipeline := importer.New(s)
	if ok, provider := pipeline.LLMConfigured(); ok {
		log.Printf("AI import: live LLM enabled (%s)", provider)
	} else {
		log.Println("AI import: using local deterministic parser (set ANTHROPIC_API_KEY or GEMINI_API_KEY for live LLM)")
	}

	distSub, err := fs.Sub(web.DistFS, "dist")
	if err != nil {
		log.Fatalf("failed to load embedded frontend dist: %v", err)
	}

	handler := server.New(s, pipeline, distSub)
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

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = httpServer.Shutdown(ctx)
	log.Println("Server stopped cleanly")
}

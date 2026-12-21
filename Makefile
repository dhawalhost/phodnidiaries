.DEFAULT_GOAL := help
.PHONY: help build test run run-local run-hotswap bridge dev dev-go dev-web deploy-ui migrate db-up db-down

UI_RELEASES_DIR ?= /tmp/phodni-ui/releases
UI_CURRENT_LINK ?= /tmp/phodni-ui/current
ENV_LOAD = if [ -f .env ]; then set -a && . ./.env && set +a; fi

help: ## Show available make commands
	@grep -E '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

build: ## Build Vite frontend and single Go binary (bin/phodni)
	cd web && npm run build
	go build -o bin/phodni ./cmd/phodni

test: ## Run frontend (Vitest) and Go tests
	cd web && npm test
	go test -v ./internal/...

run: build ## Load .env, build, and run server (embedded UI)
	@$(ENV_LOAD); ./bin/phodni

run-local: build ## Load .env, build, and run with local subscription CLIs (claude/codex/gemini/cursor-agent/agy/grok)
	@$(ENV_LOAD); ENABLE_LOCAL_CLI=true ./bin/phodni

bridge: ## Run localhost subscription-AI companion bridge (no database needed)
	go run ./cmd/phodni bridge

run-hotswap: ## Load .env and run with WEB_DIST_DIR symlink for zero-restart UI updates
	@if [ ! -e "$(UI_CURRENT_LINK)" ]; then $(MAKE) deploy-ui; fi
	go build -o bin/phodni ./cmd/phodni
	@$(ENV_LOAD); ENABLE_LOCAL_CLI=true WEB_DIST_DIR="$(UI_CURRENT_LINK)" ./bin/phodni

deploy-ui: ## Build UI into a timestamped dir and atomically swap symlink (no Go restart needed)
	cd web && npm run build
	@REL="$(UI_RELEASES_DIR)/$$(date +%Y%m%d%H%M%S)"; \
	mkdir -p "$$REL" && cp -R web/dist/. "$$REL"/ && \
	ln -sfn "$$REL" "$(UI_CURRENT_LINK)" && \
	echo "Swapped UI -> $$REL (via $(UI_CURRENT_LINK))"

dev-go: ## Run Go server with .env and local CLIs enabled
	@$(ENV_LOAD); ENABLE_LOCAL_CLI=true go run ./cmd/phodni

dev-web: ## Run Vite HMR dev server on :5173 (proxies /api to :8080)
	cd web && npm run dev

dev: ## Run Go backend (:8080) and Vite HMR (:5173) together (Ctrl+C stops both)
	@trap 'kill 0' INT TERM EXIT; \
	($(ENV_LOAD); ENABLE_LOCAL_CLI=true go run ./cmd/phodni) & \
	(cd web && npm run dev) & \
	wait

migrate: ## Load .env and run idempotent SQL migrations
	@$(ENV_LOAD); go run ./cmd/phodni migrate

db-up: ## Start local Docker Postgres 16
	docker compose up -d

db-down: ## Stop local Docker Postgres 16
	docker compose down

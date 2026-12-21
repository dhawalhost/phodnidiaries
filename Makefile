.PHONY: build test run db-up db-down migrate deploy-ui dev-go dev-web

build:
	cd web && npm run build
	go build -o bin/phodni ./cmd/phodni

test:
	cd web && npm test
	go test -v ./internal/...

db-up:
	docker compose up -d

db-down:
	docker compose down

migrate:
	./bin/phodni migrate

# Build Vite dist into a timestamped release dir and atomically swap symlink (zero Go rebuild/restart).
UI_RELEASES_DIR ?= /tmp/phodni-ui/releases
UI_CURRENT_LINK ?= /tmp/phodni-ui/current
deploy-ui:
	cd web && npm run build
	@REL="$(UI_RELEASES_DIR)/$$(date +%Y%m%d%H%M%S)"; \
	mkdir -p "$$REL" && cp -R web/dist/. "$$REL"/ && \
	ln -sfn "$$REL" "$(UI_CURRENT_LINK)" && \
	echo "Swapped UI -> $$REL (via $(UI_CURRENT_LINK))"

run: build
	./bin/phodni

dev-go:
	go run ./cmd/phodni

dev-web:
	cd web && npm run dev

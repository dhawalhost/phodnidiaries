.PHONY: build test run dev-go dev-web

build:
	cd web && npm run build
	go build -o bin/phodni ./cmd/phodni

test:
	cd web && npm test
	go test -v ./internal/...

run: build
	./bin/phodni

dev-go:
	go run ./cmd/phodni

dev-web:
	cd web && npm run dev

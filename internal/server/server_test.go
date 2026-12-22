package server_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/dhawalhost/phodnidiaries/internal/importer"
	"github.com/dhawalhost/phodnidiaries/internal/model"
	"github.com/dhawalhost/phodnidiaries/internal/server"
	"github.com/dhawalhost/phodnidiaries/internal/store"
	"github.com/dhawalhost/phodnidiaries/internal/testfixtures"
)

func newTestServer(t *testing.T) (*server.Server, *importer.Pipeline) {
	t.Helper()
	s := store.NewMemory(testfixtures.Ingredients(), testfixtures.Glossary(), testfixtures.Recipes())
	p := importer.New(s)
	p.SetStageDelay(0)
	dist := fstest.MapFS{
		"index.html": {
			Data: []byte(`<!doctype html><html lang="en"><head><title>Phodni Diaries</title><meta name="description" content="Phodni Diaries description" /></head><body><div id="root"></div></body></html>`),
		},
	}
	return server.New(s, p, dist), p
}

func TestSSRRecipeSEOAndJSONLD(t *testing.T) {
	srv, _ := newTestServer(t)

	for _, tc := range []struct {
		path string
		want []string
	}{
		{"/en/recipe/dal-tadka", []string{`lang="en"`, `"@type":"Recipe"`, "Dal Tadka", "calories"}},
		{"/hi/recipe/dal-tadka", []string{`lang="hi"`, `"@type":"Recipe"`, "दाल तड़का", `hreflang="hi"`}},
	} {
		req := httptest.NewRequest(http.MethodGet, tc.path, nil)
		rec := httptest.NewRecorder()
		srv.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("%s returned %d", tc.path, rec.Code)
		}
		if cc := rec.Header().Get("Cache-Control"); cc != "no-cache" {
			t.Fatalf("expected Cache-Control: no-cache on HTML, got %q", cc)
		}
		body := rec.Body.String()
		for _, w := range tc.want {
			if !strings.Contains(body, w) {
				t.Fatalf("%s missing %q in HTML", tc.path, w)
			}
		}
	}

	req := httptest.NewRequest(http.MethodGet, "/en/recipe/does-not-exist", nil)
	rec := httptest.NewRecorder()
	srv.ServeHTTP(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for unknown recipe, got %d", rec.Code)
	}
}

func TestWebDistHotSwapAndCacheHeaders(t *testing.T) {
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "assets"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte(`<!doctype html><html lang="en"><head><title>Phodni Diaries</title><meta name="description" content="Phodni Diaries description" /></head><body>UI-V1</body></html>`), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "assets", "app-1.js"), []byte(`console.log("v1")`), 0o644); err != nil {
		t.Fatal(err)
	}

	s := store.NewMemory(testfixtures.Ingredients(), testfixtures.Glossary(), testfixtures.Recipes())
	p := importer.New(s)
	srv := server.New(s, p, os.DirFS(dir))

	// Check v1 HTML + no-cache
	r1 := httptest.NewRecorder()
	srv.ServeHTTP(r1, httptest.NewRequest(http.MethodGet, "/en", nil))
	if r1.Code != http.StatusOK || !strings.Contains(r1.Body.String(), "UI-V1") {
		t.Fatalf("expected UI-V1, got code=%d body=%s", r1.Code, r1.Body.String())
	}
	if cc := r1.Header().Get("Cache-Control"); cc != "no-cache" {
		t.Fatalf("expected no-cache on HTML, got %q", cc)
	}

	// Check immutable header on /assets/*
	ra := httptest.NewRecorder()
	srv.ServeHTTP(ra, httptest.NewRequest(http.MethodGet, "/assets/app-1.js", nil))
	if cc := ra.Header().Get("Cache-Control"); !strings.Contains(cc, "immutable") {
		t.Fatalf("expected immutable cache header on /assets/app-1.js, got %q", cc)
	}

	// Swap index.html on disk WITHOUT restarting the server
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte(`<!doctype html><html lang="en"><head><title>Phodni Diaries</title><meta name="description" content="Phodni Diaries description" /></head><body>UI-V2</body></html>`), 0o644); err != nil {
		t.Fatal(err)
	}
	r2 := httptest.NewRecorder()
	srv.ServeHTTP(r2, httptest.NewRequest(http.MethodGet, "/en", nil))
	if r2.Code != http.StatusOK || !strings.Contains(r2.Body.String(), "UI-V2") {
		t.Fatalf("expected hot-swapped UI-V2 without restart, got code=%d body=%s", r2.Code, r2.Body.String())
	}
}

func TestBootstrapAndSearchAPI(t *testing.T) {
	srv, _ := newTestServer(t)

	req := httptest.NewRequest(http.MethodGet, "/api/bootstrap", nil)
	rec := httptest.NewRecorder()
	srv.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("bootstrap status %d", rec.Code)
	}
	var payload model.BootstrapPayload
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	if len(payload.Recipes) != 6 || len(payload.Ingredients) < 40 {
		t.Fatalf("unexpected seed counts: recipes=%d ingredients=%d", len(payload.Recipes), len(payload.Ingredients))
	}

	sreq := httptest.NewRequest(http.MethodGet, "/api/search?q=daal", nil)
	srec := httptest.NewRecorder()
	srv.ServeHTTP(srec, sreq)
	if !strings.Contains(srec.Body.String(), "dal-tadka") {
		t.Fatalf("expected dal-tadka in search response, got %s", srec.Body.String())
	}
}

func TestImportSubmitModeratePublishAndSSR(t *testing.T) {
	srv, p := newTestServer(t)
	job := p.RunSync(importer.Request{
		SourceType: "text",
		RawText:    "Simple Jeera Aloo\nServes 2\nIngredients:\n- 2 medium potatoes\n- 1 tsp jeera\n- some oil\nSteps:\n1. Cook potatoes with cumin seeds for 8 min.",
		AuthorName: "Meena",
	})
	if job.Recipe == nil {
		t.Fatal("expected parsed recipe")
	}

	subBody, _ := json.Marshal(map[string]any{
		"recipe":     job.Recipe,
		"authorId":   "meena",
		"authorName": "Meena",
	})
	req := httptest.NewRequest(http.MethodPost, "/api/submissions", bytes.NewReader(subBody))
	rec := httptest.NewRecorder()
	srv.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("submit status %d: %s", rec.Code, rec.Body.String())
	}
	var sub model.Submission
	_ = json.Unmarshal(rec.Body.Bytes(), &sub)

	modBody, _ := json.Marshal(map[string]string{"action": "publish", "modName": "Dhawal"})
	mreq := httptest.NewRequest(http.MethodPost, "/api/moderation/submissions/"+sub.ID, bytes.NewReader(modBody))
	mrec := httptest.NewRecorder()
	srv.ServeHTTP(mrec, mreq)
	if mrec.Code != http.StatusOK {
		t.Fatalf("moderate status %d: %s", mrec.Code, mrec.Body.String())
	}
	var published model.Submission
	_ = json.Unmarshal(mrec.Body.Bytes(), &published)

	seoReq := httptest.NewRequest(http.MethodGet, "/en/recipe/"+published.Recipe.Slug, nil)
	seoRec := httptest.NewRecorder()
	srv.ServeHTTP(seoRec, seoReq)
	if seoRec.Code != http.StatusOK || !strings.Contains(seoRec.Body.String(), "Simple Jeera Aloo") {
		t.Fatalf("published recipe should immediately render via SSR: code=%d", seoRec.Code)
	}
}

func TestEditEscalateApproveAndThreeReportAutoHide(t *testing.T) {
	srv, _ := newTestServer(t)

	editBody, _ := json.Marshal(map[string]any{
		"proposerId":   "meena",
		"proposerName": "Meena",
		"reason":       "Clarify serving size",
		"after": map[string]any{
			"baseServings": 6,
		},
	})
	req := httptest.NewRequest(http.MethodPost, "/api/recipes/jeera-rice/edits", bytes.NewReader(editBody))
	rec := httptest.NewRecorder()
	srv.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create edit status %d: %s", rec.Code, rec.Body.String())
	}
	var edit model.EditSuggestion
	_ = json.Unmarshal(rec.Body.Bytes(), &edit)

	exReq := httptest.NewRequest(http.MethodPost, "/api/edits/"+edit.ID+"/expire", nil)
	exRec := httptest.NewRecorder()
	srv.ServeHTTP(exRec, exReq)
	if !strings.Contains(exRec.Body.String(), `"escalated"`) {
		t.Fatalf("expected escalated status, got %s", exRec.Body.String())
	}

	resBody, _ := json.Marshal(map[string]string{"action": "approve", "resolverName": "Dhawal"})
	rreq := httptest.NewRequest(http.MethodPost, "/api/edits/"+edit.ID+"/resolve", bytes.NewReader(resBody))
	rrec := httptest.NewRecorder()
	srv.ServeHTTP(rrec, rreq)
	if rrec.Code != http.StatusOK {
		t.Fatalf("resolve edit status %d", rrec.Code)
	}

	for i, user := range []string{"u1", "u2", "u3"} {
		repBody, _ := json.Marshal(map[string]string{
			"reporterId":   user,
			"reporterName": user,
			"reason":       "wrong_nutrition",
		})
		preq := httptest.NewRequest(http.MethodPost, "/api/recipes/jeera-rice/report", bytes.NewReader(repBody))
		prec := httptest.NewRecorder()
		srv.ServeHTTP(prec, preq)
		if prec.Code != http.StatusCreated {
			t.Fatalf("report %d status %d", i+1, prec.Code)
		}
		if i == 2 && !strings.Contains(prec.Body.String(), `"autoHidden":true`) {
			t.Fatalf("expected autoHidden=true on 3rd distinct report, got %s", prec.Body.String())
		}
	}

	getReq := httptest.NewRequest(http.MethodGet, "/api/recipes/jeera-rice", nil)
	getRec := httptest.NewRecorder()
	srv.ServeHTTP(getRec, getReq)
	if getRec.Code != http.StatusNotFound {
		t.Fatalf("hidden recipe should return 404 from public API, got %d", getRec.Code)
	}
}

func TestEmptyListEndpointsReturnArraysNotNull(t *testing.T) {
	srv, _ := newTestServer(t)

	for _, path := range []string{"/api/submissions", "/api/reports"} {
		rec := httptest.NewRecorder()
		srv.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		if rec.Code != http.StatusOK {
			t.Fatalf("%s returned status %d", path, rec.Code)
		}
		if got := strings.TrimSpace(rec.Body.String()); got != "[]" {
			t.Fatalf("%s expected [], got %s", path, got)
		}
	}

	mrec := httptest.NewRecorder()
	srv.ServeHTTP(mrec, httptest.NewRequest(http.MethodGet, "/api/moderation/queue", nil))
	if mrec.Code != http.StatusOK {
		t.Fatalf("/api/moderation/queue returned status %d", mrec.Code)
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(mrec.Body.Bytes(), &raw); err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"submissions", "edits", "reports", "allRecipes"} {
		val := strings.TrimSpace(string(raw[key]))
		if val == "" || val == "null" || val[0] != '[' {
			t.Fatalf("/api/moderation/queue key %q expected JSON array, got %q", key, val)
		}
	}
}

func TestConnectorsAPIDisabledByDefault(t *testing.T) {
	t.Setenv("ENABLE_LOCAL_CLI", "false")
	srv, _ := newTestServer(t)

	rec := httptest.NewRecorder()
	srv.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/connectors", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("/api/connectors returned status %d", rec.Code)
	}
	var payload struct {
		Enabled    bool            `json:"enabled"`
		Connectors json.RawMessage `json:"connectors"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	if payload.Enabled {
		t.Fatal("expected enabled=false when ENABLE_LOCAL_CLI=false")
	}
	if val := strings.TrimSpace(string(payload.Connectors)); val == "" || val[0] != '[' {
		t.Fatalf("expected connectors JSON array, got %q", val)
	}

	crec := httptest.NewRecorder()
	srv.ServeHTTP(crec, httptest.NewRequest(http.MethodPost, "/api/connectors/claude/connect", nil))
	if crec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when local connectors disabled, got %d", crec.Code)
	}

	srec := httptest.NewRecorder()
	srv.ServeHTTP(srec, httptest.NewRequest(http.MethodPost, "/api/connectors/claude/code", strings.NewReader(`{"code":"test"}`)))
	if srec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for code submission when local connectors disabled, got %d", srec.Code)
	}
}

package server_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/dhawalhost/phodnidiaries/internal/importer"
	"github.com/dhawalhost/phodnidiaries/internal/model"
	"github.com/dhawalhost/phodnidiaries/internal/server"
	"github.com/dhawalhost/phodnidiaries/internal/store"
)

func newTestServer(t *testing.T) (*server.Server, *importer.Pipeline) {
	t.Helper()
	s, err := store.New()
	if err != nil {
		t.Fatal(err)
	}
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
		{"/hi/recipe/dal-tadka", []string{`lang="hi"`, `"@type":"Recipe"`, "दाल तड़का", "hreflang=\"hi\""}},
	} {
		req := httptest.NewRequest(http.MethodGet, tc.path, nil)
		rec := httptest.NewRecorder()
		srv.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("%s returned %d", tc.path, rec.Code)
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

	// 1. Suggest edit -> expire -> approve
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

	// 2. Three distinct reports auto-hide recipe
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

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

func newTestServerWithStore(t *testing.T) (*server.Server, *importer.Pipeline, *store.MemoryStore) {
	t.Helper()
	s := store.NewMemory(testfixtures.Ingredients(), testfixtures.Glossary(), testfixtures.Recipes())
	p := importer.New(s)
	p.SetStageDelay(0)
	dist := fstest.MapFS{
		"index.html": {
			Data: []byte(`<!doctype html><html lang="en"><head><title>Phodni Diaries</title><meta name="description" content="Phodni Diaries description" /></head><body><div id="root"></div></body></html>`),
		},
	}
	return server.New(s, p, dist), p, s
}

func registerUser(t *testing.T, srv http.Handler, name, email, password string) (*http.Cookie, model.User) {
	t.Helper()
	body, _ := json.Marshal(map[string]any{
		"displayName":            name,
		"email":                  email,
		"password":               password,
		"preferredLang":          "en",
		"confirmAge18":           true,
		"acceptTerms":            true,
		"consentAnalytics":       false,
		"consentPersonalizedAds": false,
	})
	rec := httptest.NewRecorder()
	srv.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/auth/register", bytes.NewReader(body)))
	if rec.Code != http.StatusCreated {
		t.Fatalf("register %s failed: code=%d body=%s", email, rec.Code, rec.Body.String())
	}
	var resp struct {
		User model.User `json:"user"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	var cookie *http.Cookie
	for _, c := range rec.Result().Cookies() {
		if c.Name == "phodni_session" {
			cookie = c
			break
		}
	}
	if cookie == nil {
		t.Fatal("expected HttpOnly phodni_session cookie on register")
	}
	if !cookie.HttpOnly {
		t.Fatal("expected phodni_session cookie to be HttpOnly")
	}
	return cookie, resp.User
}

func authedReq(method, target string, body []byte, cookie *http.Cookie) *http.Request {
	req := httptest.NewRequest(method, target, bytes.NewReader(body))
	if cookie != nil {
		req.AddCookie(cookie)
	}
	return req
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

	r1 := httptest.NewRecorder()
	srv.ServeHTTP(r1, httptest.NewRequest(http.MethodGet, "/en", nil))
	if r1.Code != http.StatusOK || !strings.Contains(r1.Body.String(), "UI-V1") {
		t.Fatalf("expected UI-V1, got code=%d body=%s", r1.Code, r1.Body.String())
	}
	if cc := r1.Header().Get("Cache-Control"); cc != "no-cache" {
		t.Fatalf("expected no-cache on HTML, got %q", cc)
	}

	ra := httptest.NewRecorder()
	srv.ServeHTTP(ra, httptest.NewRequest(http.MethodGet, "/assets/app-1.js", nil))
	if cc := ra.Header().Get("Cache-Control"); !strings.Contains(cc, "immutable") {
		t.Fatalf("expected immutable cache header on /assets/app-1.js, got %q", cc)
	}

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

	rec := httptest.NewRecorder()
	srv.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/bootstrap", nil))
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

	srec := httptest.NewRecorder()
	srv.ServeHTTP(srec, httptest.NewRequest(http.MethodGet, "/api/search?q=daal", nil))
	if !strings.Contains(srec.Body.String(), "dal-tadka") {
		t.Fatalf("expected dal-tadka in search response, got %s", srec.Body.String())
	}
}

func TestImportSubmitModeratePublishAndSSR(t *testing.T) {
	srv, p, st := newTestServerWithStore(t)
	modCookie, modUser := registerUser(t, srv, "Dhawal", "dhawal@example.com", "strong-pass-123")
	if modUser.ContributorLevel != "new" {
		t.Fatalf("expected unallowlisted first user to start as 'new', got %s", modUser.ContributorLevel)
	}
	if _, err := st.PromoteUser("dhawal@example.com", "moderator"); err != nil {
		t.Fatal(err)
	}
	userCookie, regUser := registerUser(t, srv, "Meena", "meena@example.com", "strong-pass-456")
	if regUser.ContributorLevel != "new" {
		t.Fatalf("expected second user to be 'new', got %s", regUser.ContributorLevel)
	}

	job := p.RunSync(importer.Request{
		SourceType: "text",
		RawText:    "Simple Jeera Aloo\nServes 2\nIngredients:\n- 2 medium potatoes\n- 1 tsp jeera\n- some oil\nSteps:\n1. Cook potatoes with cumin seeds for 8 min.",
		AuthorName: "Meena",
	})
	if job.Recipe == nil {
		t.Fatal("expected parsed recipe")
	}

	subBody, _ := json.Marshal(map[string]any{"recipe": job.Recipe})
	rec := httptest.NewRecorder()
	srv.ServeHTTP(rec, authedReq(http.MethodPost, "/api/submissions", subBody, userCookie))
	if rec.Code != http.StatusCreated {
		t.Fatalf("submit status %d: %s", rec.Code, rec.Body.String())
	}
	var sub model.Submission
	_ = json.Unmarshal(rec.Body.Bytes(), &sub)
	if sub.AuthorID != regUser.ID {
		t.Fatalf("expected server to enforce session AuthorID=%s, got %s", regUser.ID, sub.AuthorID)
	}

	// Regular user cannot publish via moderation endpoint
	modBody, _ := json.Marshal(map[string]string{"action": "publish"})
	forbidRec := httptest.NewRecorder()
	srv.ServeHTTP(forbidRec, authedReq(http.MethodPost, "/api/moderation/submissions/"+sub.ID, modBody, userCookie))
	if forbidRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-moderator publish, got %d", forbidRec.Code)
	}

	// Moderator can publish
	mrec := httptest.NewRecorder()
	srv.ServeHTTP(mrec, authedReq(http.MethodPost, "/api/moderation/submissions/"+sub.ID, modBody, modCookie))
	if mrec.Code != http.StatusOK {
		t.Fatalf("moderate status %d: %s", mrec.Code, mrec.Body.String())
	}
	var published model.Submission
	_ = json.Unmarshal(mrec.Body.Bytes(), &published)

	seoRec := httptest.NewRecorder()
	srv.ServeHTTP(seoRec, httptest.NewRequest(http.MethodGet, "/en/recipe/"+published.Recipe.Slug, nil))
	if seoRec.Code != http.StatusOK || !strings.Contains(seoRec.Body.String(), "Simple Jeera Aloo") {
		t.Fatalf("published recipe should immediately render via SSR: code=%d", seoRec.Code)
	}
}

func TestEditEscalateApproveAndThreeReportAutoHide(t *testing.T) {
	srv, _, st := newTestServerWithStore(t)
	modCookie, _ := registerUser(t, srv, "Dhawal", "mod@example.com", "strong-pass-123")
	if _, err := st.PromoteUser("mod@example.com", "moderator"); err != nil {
		t.Fatal(err)
	}
	u1, _ := registerUser(t, srv, "User One", "u1@example.com", "strong-pass-123")
	u2, _ := registerUser(t, srv, "User Two", "u2@example.com", "strong-pass-123")
	u3, _ := registerUser(t, srv, "User Three", "u3@example.com", "strong-pass-123")

	editBody, _ := json.Marshal(map[string]any{
		"reason": "Clarify serving size",
		"after":  map[string]any{"baseServings": 6},
	})
	rec := httptest.NewRecorder()
	srv.ServeHTTP(rec, authedReq(http.MethodPost, "/api/recipes/jeera-rice/edits", editBody, u1))
	if rec.Code != http.StatusCreated {
		t.Fatalf("create edit status %d: %s", rec.Code, rec.Body.String())
	}
	var edit model.EditSuggestion
	_ = json.Unmarshal(rec.Body.Bytes(), &edit)

	// Non-owner / non-moderator cannot resolve edit
	resBody, _ := json.Marshal(map[string]string{"action": "approve"})
	frec := httptest.NewRecorder()
	srv.ServeHTTP(frec, authedReq(http.MethodPost, "/api/edits/"+edit.ID+"/resolve", resBody, u2))
	if frec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 resolving someone else's edit, got %d", frec.Code)
	}

	// Moderator escalates & approves
	exRec := httptest.NewRecorder()
	srv.ServeHTTP(exRec, authedReq(http.MethodPost, "/api/edits/"+edit.ID+"/expire", nil, modCookie))
	if !strings.Contains(exRec.Body.String(), `"escalated"`) {
		t.Fatalf("expected escalated status, got %s", exRec.Body.String())
	}

	rrec := httptest.NewRecorder()
	srv.ServeHTTP(rrec, authedReq(http.MethodPost, "/api/edits/"+edit.ID+"/resolve", resBody, modCookie))
	if rrec.Code != http.StatusOK {
		t.Fatalf("resolve edit status %d", rrec.Code)
	}

	for i, c := range []*http.Cookie{u1, u2, u3} {
		repBody, _ := json.Marshal(map[string]string{"reason": "wrong_nutrition"})
		prec := httptest.NewRecorder()
		srv.ServeHTTP(prec, authedReq(http.MethodPost, "/api/recipes/jeera-rice/report", repBody, c))
		if prec.Code != http.StatusCreated {
			t.Fatalf("report %d status %d: %s", i+1, prec.Code, prec.Body.String())
		}
		if i == 2 && !strings.Contains(prec.Body.String(), `"autoHidden":true`) {
			t.Fatalf("expected autoHidden=true on 3rd distinct report, got %s", prec.Body.String())
		}
	}

	getRec := httptest.NewRecorder()
	srv.ServeHTTP(getRec, httptest.NewRequest(http.MethodGet, "/api/recipes/jeera-rice", nil))
	if getRec.Code != http.StatusNotFound {
		t.Fatalf("hidden recipe should return 404 from public API, got %d", getRec.Code)
	}
}

func TestEmptyListEndpointsReturnArraysNotNull(t *testing.T) {
	srv, _, st := newTestServerWithStore(t)
	modCookie, _ := registerUser(t, srv, "Mod", "mod@example.com", "strong-pass-123")
	if _, err := st.PromoteUser("mod@example.com", "moderator"); err != nil {
		t.Fatal(err)
	}

	for _, path := range []string{"/api/submissions", "/api/reports"} {
		rec := httptest.NewRecorder()
		srv.ServeHTTP(rec, authedReq(http.MethodGet, path, nil, modCookie))
		if rec.Code != http.StatusOK {
			t.Fatalf("%s returned status %d", path, rec.Code)
		}
		if got := strings.TrimSpace(rec.Body.String()); got != "[]" {
			t.Fatalf("%s expected [], got %s", path, got)
		}
	}

	mrec := httptest.NewRecorder()
	srv.ServeHTTP(mrec, authedReq(http.MethodGet, "/api/moderation/queue", nil, modCookie))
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

func TestAuthGuardsAndRBAC(t *testing.T) {
	t.Setenv("ENABLE_LOCAL_CLI", "false")
	srv, _ := newTestServer(t)

	// Unauthenticated callers must get 401 on all guarded endpoints.
	for _, tc := range []struct{ method, path string }{
		{http.MethodPost, "/api/imports"},
		{http.MethodGet, "/api/submissions"},
		{http.MethodPost, "/api/submissions"},
		{http.MethodPost, "/api/recipes/dal-tadka/rate"},
		{http.MethodPost, "/api/recipes/dal-tadka/edits"},
		{http.MethodPost, "/api/recipes/dal-tadka/report"},
		{http.MethodGet, "/api/moderation/queue"},
		{http.MethodGet, "/api/reports"},
		{http.MethodGet, "/api/connectors"},
		{http.MethodPost, "/api/connectors/claude/connect"},
		{http.MethodPost, "/api/connectors/claude/code"},
	} {
		rec := httptest.NewRecorder()
		srv.ServeHTTP(rec, httptest.NewRequest(tc.method, tc.path, bytes.NewBufferString(`{}`)))
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("guest %s %s expected 401, got %d", tc.method, tc.path, rec.Code)
		}
	}

	// Cross-origin CSRF mutation must be blocked with 403.
	csrfReq := httptest.NewRequest(http.MethodPost, "/api/auth/login", bytes.NewBufferString(`{}`))
	csrfReq.Host = "localhost:8080"
	csrfReq.Header.Set("Origin", "https://evil.example")
	csrfRec := httptest.NewRecorder()
	srv.ServeHTTP(csrfRec, csrfReq)
	if csrfRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for cross-origin POST, got %d", csrfRec.Code)
	}

	// Signup never grants super_admin, even for addresses in SUPER_ADMIN_EMAILS
	// (no email verification, so it would allow takeover). Admins are promoted explicitly.
	t.Setenv("SUPER_ADMIN_EMAILS", "owner@example.com,ops@example.com")
	srv2, _, st2 := newTestServerWithStore(t)
	adminCookie, adminUser := registerUser(t, srv2, "Owner", "owner@example.com", "strong-pass-123")
	if adminUser.ContributorLevel != "new" {
		t.Fatalf("signup must not grant roles, got %s", adminUser.ContributorLevel)
	}
	opsCookie, _ := registerUser(t, srv2, "Ops", "ops@example.com", "strong-pass-123")
	for _, email := range []string{"owner@example.com", "ops@example.com"} {
		if _, err := st2.PromoteUser(email, "super_admin"); err != nil {
			t.Fatal(err)
		}
	}
	modCookie, _ := registerUser(t, srv2, "Mod", "mod@example.com", "strong-pass-123")
	if _, err := st2.PromoteUser("mod@example.com", "moderator"); err != nil {
		t.Fatal(err)
	}
	userCookie, regUser := registerUser(t, srv2, "Cook", "cook@example.com", "strong-pass-123")
	if regUser.ContributorLevel != "new" {
		t.Fatalf("expected non-allowlisted user to get 'new', got %s", regUser.ContributorLevel)
	}

	// Regular user must get 403 on moderator & super_admin routes.
	for _, tc := range []struct{ method, path string }{
		{http.MethodGet, "/api/moderation/queue"},
		{http.MethodGet, "/api/reports"},
		{http.MethodGet, "/api/connectors"},
		{http.MethodPost, "/api/connectors/claude/connect"},
		{http.MethodGet, "/api/admin/overview"},
	} {
		rec := httptest.NewRecorder()
		srv2.ServeHTTP(rec, authedReq(tc.method, tc.path, nil, userCookie))
		if rec.Code != http.StatusForbidden {
			t.Fatalf("regular user %s %s expected 403, got %d", tc.method, tc.path, rec.Code)
		}
	}

	// Moderator CAN access community moderation queue & reports, but CANNOT access Super Admin or CLI connectors.
	for _, tc := range []struct{ method, path string }{
		{http.MethodGet, "/api/moderation/queue"},
		{http.MethodGet, "/api/reports"},
	} {
		rec := httptest.NewRecorder()
		srv2.ServeHTTP(rec, authedReq(tc.method, tc.path, nil, modCookie))
		if rec.Code != http.StatusOK {
			t.Fatalf("moderator %s %s expected 200, got %d", tc.method, tc.path, rec.Code)
		}
	}
	for _, tc := range []struct{ method, path string }{
		{http.MethodGet, "/api/admin/overview"},
		{http.MethodGet, "/api/admin/users"},
		{http.MethodGet, "/api/admin/settings"},
		{http.MethodGet, "/api/admin/ads"},
		{http.MethodGet, "/api/admin/policies"},
		{http.MethodGet, "/api/connectors"},
		{http.MethodPost, "/api/connectors/claude/connect"},
	} {
		rec := httptest.NewRecorder()
		srv2.ServeHTTP(rec, authedReq(tc.method, tc.path, nil, modCookie))
		if rec.Code != http.StatusForbidden {
			t.Fatalf("moderator %s %s expected 403 (super_admin only), got %d", tc.method, tc.path, rec.Code)
		}
	}

	// Super admin can read connectors (returns enabled=false array) and connect returns 403 because ENABLE_LOCAL_CLI=false.
	crec := httptest.NewRecorder()
	srv2.ServeHTTP(crec, authedReq(http.MethodGet, "/api/connectors", nil, adminCookie))
	if crec.Code != http.StatusOK {
		t.Fatalf("super_admin GET /api/connectors expected 200, got %d", crec.Code)
	}
	drec := httptest.NewRecorder()
	srv2.ServeHTTP(drec, authedReq(http.MethodPost, "/api/connectors/claude/connect", nil, opsCookie))
	if drec.Code != http.StatusForbidden {
		t.Fatalf("super_admin connect with ENABLE_LOCAL_CLI=false expected 403, got %d", drec.Code)
	}
}

func TestDPDPExportAndAccountDeletion(t *testing.T) {
	srv, _ := newTestServer(t)
	cookie, u := registerUser(t, srv, "Riya", "riya@example.com", "strong-pass-123")

	// Update consent toggles
	updBody := []byte(`{"consentAnalytics":true,"consentPersonalizedAds":false,"dietPref":"veg"}`)
	urec := httptest.NewRecorder()
	srv.ServeHTTP(urec, authedReq(http.MethodPatch, "/api/auth/me", updBody, cookie))
	if urec.Code != http.StatusOK || !strings.Contains(urec.Body.String(), `"consentAnalytics":true`) {
		t.Fatalf("PATCH /api/auth/me failed: code=%d body=%s", urec.Code, urec.Body.String())
	}

	// Self-serve DPDP export
	erec := httptest.NewRecorder()
	srv.ServeHTTP(erec, authedReq(http.MethodGet, "/api/auth/export", nil, cookie))
	if erec.Code != http.StatusOK || !strings.Contains(erec.Body.String(), u.Email) {
		t.Fatalf("GET /api/auth/export failed: code=%d body=%s", erec.Code, erec.Body.String())
	}

	// Self-serve account deletion invalidates session immediately
	drec := httptest.NewRecorder()
	srv.ServeHTTP(drec, authedReq(http.MethodDelete, "/api/auth/me", []byte(`{"keepRecipes":true}`), cookie))
	if drec.Code != http.StatusOK {
		t.Fatalf("DELETE /api/auth/me failed: code=%d body=%s", drec.Code, drec.Body.String())
	}

	meRec := httptest.NewRecorder()
	srv.ServeHTTP(meRec, authedReq(http.MethodGet, "/api/auth/me", nil, cookie))
	if !strings.Contains(meRec.Body.String(), `"user":null`) {
		t.Fatalf("expected session invalidated after deletion, got %s", meRec.Body.String())
	}
}

func TestAdminPortalRBACAndManagement(t *testing.T) {
	srv, _, st := newTestServerWithStore(t)
	modCookie, modUser := registerUser(t, srv, "Admin", "admin@example.com", "strong-pass-123")
	if _, err := st.PromoteUser("admin@example.com", "super_admin"); err != nil {
		t.Fatal(err)
	}
	userCookie, regUser := registerUser(t, srv, "Member", "member@example.com", "strong-pass-123")
	// Promote member to moderator — must STILL get 403 on all /api/admin/* endpoints.
	if _, err := st.PromoteUser("member@example.com", "moderator"); err != nil {
		t.Fatal(err)
	}

	// Non-super-admins (even moderators) must receive 403 on all admin routes.
	for _, tc := range []struct{ method, path string }{
		{http.MethodGet, "/api/admin/overview"},
		{http.MethodGet, "/api/admin/users"},
		{http.MethodGet, "/api/admin/recipes"},
		{http.MethodGet, "/api/admin/settings"},
		{http.MethodGet, "/api/admin/ads"},
		{http.MethodGet, "/api/admin/policies"},
		{http.MethodGet, "/api/admin/audit"},
	} {
		rec := httptest.NewRecorder()
		srv.ServeHTTP(rec, authedReq(tc.method, tc.path, nil, userCookie))
		if rec.Code != http.StatusForbidden {
			t.Fatalf("moderator %s %s expected 403, got %d", tc.method, tc.path, rec.Code)
		}
	}

	// Cannot demote the last active super_admin.
	demoteRec := httptest.NewRecorder()
	srv.ServeHTTP(demoteRec, authedReq(http.MethodPatch, "/api/admin/users/"+modUser.ID+"/role", []byte(`{"contributorLevel":"moderator"}`), modCookie))
	if demoteRec.Code != http.StatusConflict {
		t.Fatalf("expected 409 demoting last super_admin, got %d (%s)", demoteRec.Code, demoteRec.Body.String())
	}

	// Moderator can promote another user.
	promRec := httptest.NewRecorder()
	srv.ServeHTTP(promRec, authedReq(http.MethodPatch, "/api/admin/users/"+regUser.ID+"/role", []byte(`{"contributorLevel":"trusted"}`), modCookie))
	if promRec.Code != http.StatusOK || !strings.Contains(promRec.Body.String(), `"contributorLevel":"trusted"`) {
		t.Fatalf("promote failed: code=%d body=%s", promRec.Code, promRec.Body.String())
	}

	// Moderator can update recipe hidden & sponsored status.
	rrec := httptest.NewRecorder()
	srv.ServeHTTP(rrec, authedReq(http.MethodPatch, "/api/admin/recipes/kanda-poha", []byte(`{"hidden":true,"sponsoredBy":"TestBrand"}`), modCookie))
	if rrec.Code != http.StatusOK || !strings.Contains(rrec.Body.String(), `"sponsoredBy":"TestBrand"`) {
		t.Fatalf("admin recipe update failed: code=%d body=%s", rrec.Code, rrec.Body.String())
	}

	// Moderator can update settings -> immediately reflected in /ads.txt and /api/bootstrap.
	settingsBody := []byte(`{
		"ai": {"dailyImportLimit": 35, "defaultProvider": "deterministic", "anthropicModel": "claude-haiku-5-5", "geminiModel": "gemini-3.5-flash-lite", "enableLocalCli": false, "allowByok": true, "maintenanceMode": false},
		"ads": {"enabled": true, "adsensePublisherId": "ca-pub-1234567890123456", "adsTxtExtra": "", "amazonAffiliateTag": "phodni-21", "blockedCategories": ["gambling"], "maxFeedFrequency": 8},
		"site": {"grievanceEmail": "privacy@phodni.in", "supportEmail": "help@phodni.in", "announcementEn": "Welcome beta cooks", "announcementHi": "स्वागत है", "registrationOpen": true, "autoPublishThreshold": 3}
	}`)
	srec := httptest.NewRecorder()
	srv.ServeHTTP(srec, authedReq(http.MethodPut, "/api/admin/settings", settingsBody, modCookie))
	if srec.Code != http.StatusOK {
		t.Fatalf("save settings failed: code=%d body=%s", srec.Code, srec.Body.String())
	}

	adsTxtRec := httptest.NewRecorder()
	srv.ServeHTTP(adsTxtRec, httptest.NewRequest(http.MethodGet, "/ads.txt", nil))
	if adsTxtRec.Code != http.StatusOK || !strings.Contains(adsTxtRec.Body.String(), "google.com, pub-1234567890123456, DIRECT") {
		t.Fatalf("/ads.txt unexpected: code=%d body=%s", adsTxtRec.Code, adsTxtRec.Body.String())
	}

	bootRec := httptest.NewRecorder()
	srv.ServeHTTP(bootRec, httptest.NewRequest(http.MethodGet, "/api/bootstrap", nil))
	if !strings.Contains(bootRec.Body.String(), `"amazonAffiliateTag":"phodni-21"`) || !strings.Contains(bootRec.Body.String(), "Welcome beta cooks") {
		t.Fatalf("bootstrap missing updated settings: %s", bootRec.Body.String())
	}

	// Create -> update -> delete sponsor.
	spBody := []byte(`{"brandName":"DesiGhee Co","campaignLabel":"Pure A2 Ghee","tagline":{"en":"Wood-churned","hi":"शुद्ध घी"},"cta":{"en":"Explore","hi":"देखें"},"targetUrl":"https://example.com/ghee","placement":"feed","category":"Dairy","isActive":true}`)
	spRec := httptest.NewRecorder()
	srv.ServeHTTP(spRec, authedReq(http.MethodPost, "/api/admin/ads/sponsors", spBody, modCookie))
	if spRec.Code != http.StatusCreated {
		t.Fatalf("create sponsor failed: code=%d body=%s", spRec.Code, spRec.Body.String())
	}
	var spResp struct {
		Sponsor struct {
			ID string `json:"id"`
		} `json:"sponsor"`
	}
	_ = json.Unmarshal(spRec.Body.Bytes(), &spResp)
	if spResp.Sponsor.ID == "" {
		t.Fatalf("missing sponsor id in response: %s", spRec.Body.String())
	}
	updSpRec := httptest.NewRecorder()
	srv.ServeHTTP(updSpRec, authedReq(http.MethodPut, "/api/admin/ads/sponsors/"+spResp.Sponsor.ID, []byte(`{"brandName":"DesiGhee Co","campaignLabel":"Festive Ghee","targetUrl":"https://example.com/ghee","placement":"feed","category":"dairy","isActive":false}`), modCookie))
	if updSpRec.Code != http.StatusOK {
		t.Fatalf("update sponsor failed: code=%d body=%s", updSpRec.Code, updSpRec.Body.String())
	}
	// Blocked categories are enforced: refused on create, and hidden if blocked later.
	blockedRec := httptest.NewRecorder()
	srv.ServeHTTP(blockedRec, authedReq(http.MethodPost, "/api/admin/ads/sponsors", []byte(`{"brandName":"LuckyBet","targetUrl":"https://example.com/bet","placement":"feed","category":"Gambling","isActive":true}`), modCookie))
	if blockedRec.Code != http.StatusBadRequest || !strings.Contains(blockedRec.Body.String(), "blocked") {
		t.Fatalf("blocked category should be refused: code=%d body=%s", blockedRec.Code, blockedRec.Body.String())
	}
	if !strings.Contains(bootRec.Body.String(), `"maxFeedFrequency":8`) {
		t.Fatalf("bootstrap should expose maxFeedFrequency: %s", bootRec.Body.String())
	}
	spiceRec := httptest.NewRecorder()
	srv.ServeHTTP(spiceRec, authedReq(http.MethodPost, "/api/admin/ads/sponsors", []byte(`{"brandName":"Spice House","targetUrl":"https://example.com/spice","placement":"feed","category":"spices","isActive":true}`), modCookie))
	if spiceRec.Code != http.StatusCreated {
		t.Fatalf("create spice sponsor failed: %d %s", spiceRec.Code, spiceRec.Body.String())
	}
	bootHas := func() bool {
		rec := httptest.NewRecorder()
		srv.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/bootstrap", nil))
		return strings.Contains(rec.Body.String(), "Spice House")
	}
	if !bootHas() {
		t.Fatal("active spices sponsor should be public")
	}
	blockSpices := strings.Replace(string(settingsBody), `"blockedCategories": ["gambling"]`, `"blockedCategories": ["gambling", "spices"]`, 1)
	rec2 := httptest.NewRecorder()
	srv.ServeHTTP(rec2, authedReq(http.MethodPut, "/api/admin/settings", []byte(blockSpices), modCookie))
	if rec2.Code != http.StatusOK || bootHas() {
		t.Fatalf("sponsor in a newly blocked category should be hidden (save code %d)", rec2.Code)
	}

	delSpRec := httptest.NewRecorder()
	srv.ServeHTTP(delSpRec, authedReq(http.MethodDelete, "/api/admin/ads/sponsors/"+spResp.Sponsor.ID, nil, modCookie))
	if delSpRec.Code != http.StatusOK {
		t.Fatalf("delete sponsor failed: code=%d body=%s", delSpRec.Code, delSpRec.Body.String())
	}

	// Update policy -> readable publicly.
	polBody := []byte(`{"eyebrow":{"en":"DPDP Notice","hi":"DPDP सूचना"},"title":{"en":"Updated Privacy Policy","hi":"अपडेटेड गोपनीयता नीति"},"sectionsEn":[{"heading":"1. Intro","body":["Updated body text."]}],"sectionsHi":[{"heading":"1. परिचय","body":["अपडेटेड हिंदी।"]}]}`)
	polRec := httptest.NewRecorder()
	srv.ServeHTTP(polRec, authedReq(http.MethodPut, "/api/admin/policies/privacy", polBody, modCookie))
	if polRec.Code != http.StatusOK || !strings.Contains(polRec.Body.String(), `"version":2`) {
		t.Fatalf("save policy failed: code=%d body=%s", polRec.Code, polRec.Body.String())
	}
	pubPolRec := httptest.NewRecorder()
	srv.ServeHTTP(pubPolRec, httptest.NewRequest(http.MethodGet, "/api/policies/privacy", nil))
	if pubPolRec.Code != http.StatusOK || !strings.Contains(pubPolRec.Body.String(), "Updated Privacy Policy") {
		t.Fatalf("public policy GET failed: code=%d body=%s", pubPolRec.Code, pubPolRec.Body.String())
	}

	// Audit log contains recorded actions.
	audRec := httptest.NewRecorder()
	srv.ServeHTTP(audRec, authedReq(http.MethodGet, "/api/admin/audit", nil, modCookie))
	if audRec.Code != http.StatusOK || !strings.Contains(audRec.Body.String(), "policy.updated") {
		t.Fatalf("audit log missing expected entries: code=%d body=%s", audRec.Code, audRec.Body.String())
	}
}

func TestAutoPublishAndContributorLevels(t *testing.T) {
	srv, _, st := newTestServerWithStore(t)
	cookie, author := registerUser(t, srv, "Meena", "meena@example.com", "strong-pass-123")
	modCookie, _ := registerUser(t, srv, "Mod", "mod2@example.com", "strong-pass-123")
	if _, err := st.PromoteUser("mod2@example.com", "moderator"); err != nil {
		t.Fatal(err)
	}
	submit := func(title string, extra string) map[string]any {
		body := []byte(`{"recipe":{"slug":"","title":{"en":"` + title + `","hi":"` + title + `"},"baseServings":2,"groups":[{"name":{"en":"Main","hi":"मुख्य"},"items":[{"ing":"basmati-rice","qty":1,"unit":"cup"}]}],"steps":[{"text":{"en":"Cook it well.","hi":"अच्छे से पकाएँ।"}}]}` + extra + `}`)
		rec := httptest.NewRecorder()
		srv.ServeHTTP(rec, authedReq(http.MethodPost, "/api/submissions", body, cookie))
		if rec.Code != http.StatusCreated {
			t.Fatalf("submit %s: %d %s", title, rec.Code, rec.Body.String())
		}
		var out map[string]any
		_ = json.Unmarshal(rec.Body.Bytes(), &out)
		return out
	}
	approve := func(id string) {
		rec := httptest.NewRecorder()
		srv.ServeHTTP(rec, authedReq(http.MethodPost, "/api/moderation/submissions/"+id, []byte(`{"action":"publish"}`), modCookie))
		if rec.Code != http.StatusOK {
			t.Fatalf("approve: %d %s", rec.Code, rec.Body.String())
		}
	}

	// Default threshold is 3: the first three wait for a moderator.
	for i, title := range []string{"Aunty Tomato Rice One", "Aunty Lemon Rice Two", "Aunty Curd Rice Three"} {
		sub := submit(title, "")
		if sub["status"] != "in_review" {
			t.Fatalf("submission %d should wait for review, got %v", i+1, sub["status"])
		}
		approve(sub["id"].(string))
	}
	level := func() string {
		for _, u := range st.ListUsers() {
			if u.ID == author.ID {
				return u.ContributorLevel
			}
		}
		return ""
	}
	if got := level(); got != "contributor" {
		t.Fatalf("after 3 published recipes level = %q, want contributor", got)
	}

	// The fourth (a different dish, so not a duplicate) publishes straight away...
	fourth := []byte(`{"recipe":{"slug":"","title":{"en":"Meena's Paneer Tikka","hi":"पनीर टिक्का"},"baseServings":2,"groups":[{"name":{"en":"Main","hi":"मुख्य"},"items":[{"ing":"paneer","qty":200,"unit":"g"},{"ing":"curd","qty":3,"unit":"tbsp"}]}],"steps":[{"text":{"en":"Marinate and grill until golden.","hi":"मैरिनेट करके सुनहरा होने तक सेकें।"}}]}}`)
	frec := httptest.NewRecorder()
	srv.ServeHTTP(frec, authedReq(http.MethodPost, "/api/submissions", fourth, cookie))
	var fsub map[string]any
	_ = json.Unmarshal(frec.Body.Bytes(), &fsub)
	if fsub["status"] != "published" {
		t.Fatalf("4th submission should auto-publish, got %v (dups %v, warnings %v)", fsub["status"], fsub["duplicates"], fsub["safetyWarnings"])
	}
	// ...unless the server's own safety check finds something, whatever the browser sent.
	unsafe := []byte(`{"recipe":{"slug":"","title":{"en":"Slow Cooker Rajma","hi":"राजमा"},"baseServings":2,"groups":[{"name":{"en":"Main","hi":"मुख्य"},"items":[{"ing":"rajma","qty":1,"unit":"cup"}]}],"steps":[{"text":{"en":"Soak rajma and slow cook for 8 hours.","hi":"राजमा भिगोकर 8 घंटे धीमी आँच पर पकाएँ।"}}]},"safetyWarnings":[]}`)
	rec := httptest.NewRecorder()
	srv.ServeHTTP(rec, authedReq(http.MethodPost, "/api/submissions", unsafe, cookie))
	var out map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	if out["status"] != "in_review" {
		t.Fatalf("recipe with a server-side safety warning must wait for review, got %v (warnings %v)", out["status"], out["safetyWarnings"])
	}
}

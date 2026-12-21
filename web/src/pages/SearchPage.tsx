import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { RecipeCard } from "../components/RecipeBits";
import { fetchSuggestions } from "../lib/api";
import { useApp } from "../lib/AppContext";
import { applyFilters, EMPTY_SHEET, FILTERS, type SheetFilters } from "../lib/filters";
import { href, t, tx } from "../lib/i18n";
import { kitchenMatches, mainIngredients, searchRecipes } from "../lib/search";
import type { Lang, SuggestionItem } from "../lib/types";

export function SearchPage({ lang }: { lang: Lang }) {
  const { recipes, ingMap } = useApp();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();

  const kitchen = params.get("mode") === "kitchen";
  const [q, setQ] = useState(params.get("q") ?? "");
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [showSug, setShowSug] = useState(false);
  const filters = (params.get("f") ?? "").split(",").filter(Boolean);
  const [have, setHave] = useState<string[]>(() =>
    (params.get("have") ?? "").split(",").filter(Boolean),
  );
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheet, setSheet] = useState<SheetFilters>(EMPTY_SHEET);
  const [draftSheet, setDraftSheet] = useState<SheetFilters>(EMPTY_SHEET);

  const kitchenChoices = useMemo(() => {
    const ids = [...new Set(recipes.flatMap((r) => mainIngredients(r, ingMap)))];
    return ids.sort((a, b) => (ingMap[a]?.group ?? "").localeCompare(ingMap[b]?.group ?? ""));
  }, [recipes, ingMap]);

  const regions = useMemo(() => [...new Set(recipes.map((r) => r.region.en))], [recipes]);

  useEffect(() => {
    if (kitchen || q.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      fetchSuggestions(q, lang)
        .then(setSuggestions)
        .catch(() => setSuggestions([]));
    }, 150);
    return () => clearTimeout(timer);
  }, [q, lang, kitchen]);

  function setParam(name: string, value: string | null) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  }

  function toggleFilter(id: string) {
    const next = filters.includes(id) ? filters.filter((f) => f !== id) : [...filters, id];
    setParam("f", next.join(",") || null);
  }

  const activeSheetCount = [
    sheet.maxMin > 0,
    sheet.difficulty > 0,
    Boolean(sheet.region),
    sheet.maxKcal > 0,
    sheet.minProtein > 0,
  ].filter(Boolean).length;

  const filtered = applyFilters(recipes, filters, sheet);
  const results = searchRecipes(filtered, ingMap, q);
  const matches = kitchenMatches(filtered, ingMap, have);

  const filterForm = (state: SheetFilters, setState: (s: SheetFilters) => void) => (
    <div className="space-y-4 text-sm">
      <label className="block">
        <span className="font-semibold text-ink">{t(lang, "maxTimeLabel")}</span>
        <div className="relative mt-1">
          <select
            value={state.maxMin}
            onChange={(e) => setState({ ...state, maxMin: Number(e.target.value) })}
            className="h-11 w-full appearance-none rounded-xl border border-line bg-cream pl-3 pr-9 outline-none focus:border-chilli"
          >
            <option value={0}>{t(lang, "anyOption")}</option>
            <option value={15}>≤ 15 {t(lang, "min")}</option>
            <option value={25}>≤ 25 {t(lang, "min")}</option>
            <option value={30}>≤ 30 {t(lang, "min")}</option>
            <option value={45}>≤ 45 {t(lang, "min")}</option>
          </select>
          <Icon name="chevron-down" size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-soft" />
        </div>
      </label>

      <label className="block">
        <span className="font-semibold text-ink">{t(lang, "maxDifficulty")}</span>
        <div className="relative mt-1">
          <select
            value={state.difficulty}
            onChange={(e) => setState({ ...state, difficulty: Number(e.target.value) })}
            className="h-11 w-full appearance-none rounded-xl border border-line bg-cream pl-3 pr-9 outline-none focus:border-chilli"
          >
            <option value={0}>{t(lang, "anyOption")}</option>
            <option value={1}>{t(lang, "difficulty1")}</option>
            <option value={2}>
              {t(lang, "difficulty1")} / {t(lang, "difficulty2")}
            </option>
          </select>
          <Icon name="chevron-down" size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-soft" />
        </div>
      </label>

      <label className="block">
        <span className="font-semibold text-ink">{t(lang, "regionLabel")}</span>
        <div className="relative mt-1">
          <select
            value={state.region}
            onChange={(e) => setState({ ...state, region: e.target.value })}
            className="h-11 w-full appearance-none rounded-xl border border-line bg-cream pl-3 pr-9 outline-none focus:border-chilli"
          >
            <option value="">{t(lang, "anyOption")}</option>
            {regions.map((reg) => (
              <option key={reg} value={reg}>
                {reg}
              </option>
            ))}
          </select>
          <Icon name="chevron-down" size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-soft" />
        </div>
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="font-semibold text-ink">{t(lang, "maxKcalLabel")}</span>
          <input
            type="number"
            min={0}
            step={50}
            value={state.maxKcal || ""}
            placeholder="500"
            onChange={(e) => setState({ ...state, maxKcal: Number(e.target.value) || 0 })}
            className="font-mono-num mt-1 h-11 w-full rounded-xl border border-line bg-cream px-3"
          />
        </label>
        <label className="block">
          <span className="font-semibold text-ink">{t(lang, "minProteinLabel")}</span>
          <input
            type="number"
            min={0}
            step={5}
            value={state.minProtein || ""}
            placeholder="15"
            onChange={(e) => setState({ ...state, minProtein: Number(e.target.value) || 0 })}
            className="font-mono-num mt-1 h-11 w-full rounded-xl border border-line bg-cream px-3"
          />
        </label>
      </div>
    </div>
  );

  return (
    <div className="pt-6 lg:pt-10">
      <div className="border-b border-line pb-6">
        <p className="text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-chilli">
          {lang === "en" ? "Discover & Match" : "खोज और मिलान"}
        </p>
        <h1 className="mt-1 font-display text-[clamp(2rem,3.5vw,3rem)] leading-tight text-ink">
          {kitchen ? t(lang, "kitchenTitle") : t(lang, "searchTitle")}
        </h1>
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-12">
        {/* Desktop Sticky Filters Sidebar */}
        <aside className="hidden min-w-0 lg:col-span-4 lg:block">
          <div className="sticky top-24 space-y-6 rounded-[var(--radius-card)] border border-line bg-paper p-6">
            <div className="flex rounded-full border border-line bg-cream p-1 text-sm font-semibold">
              {[false, true].map((k) => (
                <button
                  key={String(k)}
                  type="button"
                  aria-pressed={kitchen === k}
                  onClick={() => setParam("mode", k ? "kitchen" : null)}
                  className={`flex-1 rounded-full py-2 transition-colors ${
                    kitchen === k ? "bg-ink text-cream" : "text-ink-soft hover:text-ink"
                  }`}
                >
                  {k ? t(lang, "whatsInKitchen").split("?")[0] : t(lang, "searchTitle")}
                </button>
              ))}
            </div>

            <div>
              <p className="mb-2.5 text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">
                {lang === "en" ? "Dietary & Pace" : "आहार और समय"}
              </p>
              <div className="flex flex-wrap gap-2">
                {FILTERS.map((f) => {
                  const on = filters.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleFilter(f.id)}
                      className={`press-tactile rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
                        on
                          ? "border-ink bg-ink text-cream"
                          : "border-line bg-cream text-ink hover:border-line-strong"
                      }`}
                    >
                      {t(lang, f.key)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-line pt-5">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">
                  {t(lang, "filtersBtn")}
                </p>
                {activeSheetCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setSheet(EMPTY_SHEET)}
                    className="text-xs font-semibold text-chilli hover:underline"
                  >
                    {t(lang, "clearFilters")}
                  </button>
                )}
              </div>
              {filterForm(sheet, setSheet)}
            </div>
          </div>
        </aside>

        {/* Results / Kitchen Main Column */}
        <div className="min-w-0 lg:col-span-8">
          {/* Mobile Segmented Mode Toggle */}
          <div className="flex rounded-full border border-line bg-paper p-1 text-sm font-semibold lg:hidden">
            {[false, true].map((k) => (
              <button
                key={String(k)}
                type="button"
                aria-pressed={kitchen === k}
                onClick={() => setParam("mode", k ? "kitchen" : null)}
                className={`flex-1 rounded-full py-2 ${kitchen === k ? "bg-ink text-cream" : ""}`}
              >
                {k ? t(lang, "kitchenTitle") : t(lang, "searchTitle")}
              </button>
            ))}
          </div>

          {!kitchen && (
            <div className="relative mt-4 lg:mt-0">
              <label className="flex h-13 items-center gap-3 rounded-full border border-line-strong bg-paper px-5 focus-within:border-chilli focus-within:ring-2 focus-within:ring-chilli/15">
                <Icon name="search" className="text-ink-soft" />
                <input
                  type="text"
                  inputMode="search"
                  value={q}
                  onFocus={() => setShowSug(true)}
                  onBlur={() => {
                    setParam("q", q || null);
                    setTimeout(() => setShowSug(false), 180);
                  }}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setShowSug(true);
                  }}
                  placeholder={t(lang, "searchPlaceholder")}
                  className="h-full flex-1 bg-transparent outline-none"
                  enterKeyHint="search"
                />
                {q && (
                  <button
                    type="button"
                    aria-label={t(lang, "close")}
                    onClick={() => {
                      setQ("");
                      setParam("q", null);
                    }}
                  >
                    <Icon name="x" className="text-ink-soft" />
                  </button>
                )}
              </label>

              {showSug && suggestions.length > 0 && (
                <ul className="absolute inset-x-0 top-15 z-20 overflow-hidden rounded-2xl border border-line bg-paper shadow-xl">
                  {suggestions.map((s, idx) => (
                    <li key={idx} className="border-b border-line last:border-b-0">
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setShowSug(false);
                          if (s.kind === "dish" && s.slug) {
                            navigate(href(lang, `/recipe/${s.slug}`));
                          } else {
                            setQ(s.label);
                            setParam("q", s.label);
                          }
                        }}
                        className="flex w-full items-center justify-between px-5 py-3 text-left hover:bg-cream"
                      >
                        <span className="font-semibold">{s.label}</span>
                        <span className="text-xs text-ink-soft">
                          {s.kind === "dish" ? s.sub ?? "Dish" : t(lang, "ingredients")}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Mobile Chips + Filter Sheet Button */}
          <div className="mt-3 flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => {
                setDraftSheet(sheet);
                setSheetOpen(true);
              }}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold ${
                activeSheetCount > 0 ? "border-chilli bg-chilli text-cream" : "border-line bg-paper"
              }`}
            >
              <Icon name="sliders" size={16} />
              {t(lang, "filtersBtn")}
              {activeSheetCount > 0 ? ` (${activeSheetCount})` : ""}
            </button>
            <div className="no-scrollbar flex min-w-0 flex-1 gap-2 overflow-x-auto">
              {FILTERS.map((f) => {
                const on = filters.includes(f.id);
                return (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleFilter(f.id)}
                    className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold ${
                      on ? "border-ink bg-ink text-cream" : "border-line bg-paper"
                    }`}
                  >
                    {t(lang, f.key)}
                  </button>
                );
              })}
            </div>
          </div>

          {kitchen ? (
            <div className="mt-4 lg:mt-0">
              <div className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
                <p className="text-sm text-ink-soft">{t(lang, "kitchenHint")}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {kitchenChoices.map((id) => {
                    const ing = ingMap[id];
                    if (!ing) return null;
                    const on = have.includes(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          setHave((h) => (on ? h.filter((x) => x !== id) : [...h, id]))
                        }
                        className={`press-tactile flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm ${
                          on
                            ? "border-leaf bg-leaf-soft font-semibold text-leaf"
                            : "border-line bg-cream text-ink"
                        }`}
                      >
                        {on && <Icon name="check" size={15} className="text-leaf" />}
                        {tx(lang, ing.name).split(" (")[0]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-6 grid gap-5 sm:grid-cols-2">
                {matches.map(({ recipe, missing }) => (
                  <div key={recipe.slug} className="flex flex-col">
                    <p
                      className={`mb-2 text-xs font-semibold uppercase tracking-wide ${
                        missing.length === 0 ? "text-leaf" : "text-ink-soft"
                      }`}
                    >
                      {missing.length === 0
                        ? `✓ ${t(lang, "canMakeNow")}`
                        : `${t(lang, "missing")}: ${missing
                            .map((id) => (ingMap[id] ? tx(lang, ingMap[id].name).split(" (")[0] : id))
                            .join(", ")}`}
                    </p>
                    <RecipeCard recipe={recipe} lang={lang} wide className="flex-1" />
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-6">
              <p className="font-mono-num text-xs text-ink-soft" aria-live="polite">
                {results.length} {t(lang, results.length === 1 ? "result" : "results")}
              </p>
              {results.length === 0 ? (
                <div className="mt-6 rounded-[var(--radius-card)] border border-line bg-paper p-10 text-center">
                  <p className="font-display text-2xl text-ink">
                    {lang === "en" ? "Nothing matched" : "कुछ नहीं मिला"}
                  </p>
                  <p className="mt-2 text-sm text-ink-soft">{t(lang, "noResults")}</p>
                </div>
              ) : (
                <div className="mt-4 grid gap-5 sm:grid-cols-2">
                  {results.map((r) => (
                    <RecipeCard key={r.slug} recipe={r} lang={lang} wide />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Bottom Sheet Filters */}
      {sheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/55 lg:hidden"
          onClick={() => setSheetOpen(false)}
        >
          <div
            className="reveal w-full max-w-md rounded-t-3xl bg-cream p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-2xl">{t(lang, "filtersBtn")}</h2>
              <button type="button" onClick={() => setSheetOpen(false)} aria-label={t(lang, "close")}>
                <Icon name="x" />
              </button>
            </div>
            {filterForm(draftSheet, setDraftSheet)}
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setDraftSheet(EMPTY_SHEET);
                  setSheet(EMPTY_SHEET);
                  setSheetOpen(false);
                }}
                className="h-12 flex-1 rounded-full border border-line-strong bg-paper font-bold"
              >
                {t(lang, "clearFilters")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSheet(draftSheet);
                  setSheetOpen(false);
                }}
                className="h-12 flex-[2] rounded-full bg-chilli font-bold text-paper"
              >
                {t(lang, "applyFilters")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { DishArt } from "../components/DishArt";
import { Icon } from "../components/Icon";
import { AdSlot, ChefHats, DietDot } from "../components/RecipeBits";
import { createEditSuggestion, createReport, fetchRecipeRatings } from "../lib/api";
import { useApp } from "../lib/AppContext";
import { href, t, tx, type StringKey } from "../lib/i18n";
import { EMPTY_LIST, EMPTY_SHOPPING, KEYS, useLocalStore } from "../lib/local-store";
import { displayAmount, fmtNutrient, gramsText, NUTRIENT_KEYS, totalsFor } from "../lib/recipe-math";
import type { Lang, Nutrients, RatingEntry, ReportItem } from "../lib/types";

const UNITS: Record<keyof Nutrients, string> = {
  kcal: "",
  protein: "g",
  carbs: "g",
  fat: "g",
  satFat: "g",
  fibre: "g",
  sugar: "g",
  sodium: "mg",
  iron: "mg",
  calcium: "mg",
  vitC: "mg",
};

/** Compact radial SVG macro ring for the Nutrition Atelier. */
function MacroRing({ protein, carbs, fat, kcal }: { protein: number; carbs: number; fat: number; kcal: number }) {
  const pK = protein * 4;
  const cK = carbs * 4;
  const fK = fat * 9;
  const total = pK + cK + fK || 1;
  const r = 42;
  const circ = 2 * Math.PI * r;
  const pLen = (pK / total) * circ;
  const cLen = (cK / total) * circ;
  const fLen = (fK / total) * circ;

  return (
    <div className="relative h-28 w-28 shrink-0">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-cream-deep)" strokeWidth="9" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="var(--color-leaf)"
          strokeWidth="9"
          strokeDasharray={`${pLen} ${circ}`}
          strokeDashoffset="0"
        />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="var(--color-turmeric)"
          strokeWidth="9"
          strokeDasharray={`${cLen} ${circ}`}
          strokeDashoffset={-pLen}
        />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="var(--color-chilli)"
          strokeWidth="9"
          strokeDasharray={`${fLen} ${circ}`}
          strokeDashoffset={-(pLen + cLen)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono-num text-xl font-semibold leading-none text-ink">
          {fmtNutrient("kcal", kcal)}
        </span>
        <span className="mt-1 text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
          kcal
        </span>
      </div>
    </div>
  );
}

export function RecipePage({ lang }: { lang: Lang }) {
  const { slug } = useParams();
  const { recipes, ingMap, mlPer, dailyRef, user, requireAuth, loading } = useApp();
  const recipe = useMemo(() => recipes.find((r) => r.slug === slug), [recipes, slug]);

  const [servings, setServings] = useState(recipe?.baseServings ?? 2);
  const [showGrams, setShowGrams] = useState(false);
  const [wholeDish, setWholeDish] = useState(false);
  const [fullNutrition, setFullNutrition] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);
  const [added, setAdded] = useState(false);
  const [openSub, setOpenSub] = useState<string | null>(null);
  const [unitTip, setUnitTip] = useState<string | null>(null);

  const [saved, setSaved] = useLocalStore(KEYS.saved, EMPTY_LIST);
  const [, setShopping] = useLocalStore(KEYS.shopping, EMPTY_SHOPPING);

  const [ratings, setRatings] = useState<RatingEntry[]>([]);
  const [editOpen, setEditOpen] = useState(false);
  const [editReason, setEditReason] = useState("");
  const [editStepIdx, setEditStepIdx] = useState(0);
  const [editStepText, setEditStepText] = useState("");
  const [editServings, setEditServings] = useState(recipe?.baseServings ?? 2);
  const [editStatus, setEditStatus] = useState<string | null>(null);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ReportItem["reason"]>("wrong_nutrition");
  const [reportDetails, setReportDetails] = useState("");
  const [reportStatus, setReportStatus] = useState<string | null>(null);

  useEffect(() => {
    if (recipe) {
      setServings(recipe.baseServings);
      setEditServings(recipe.baseServings);
      setEditStepText(recipe.steps[0]?.text[lang] ?? "");
      fetchRecipeRatings(recipe.slug)
        .then(setRatings)
        .catch(() => setRatings([]));
    }
  }, [recipe, lang]);

  if (!recipe) {
    return (
      <div className="pt-12">
        <p className="text-ink-soft">{loading ? "Loading…" : "Recipe not found."}</p>
        <Link to={href(lang)} className="mt-4 inline-block font-semibold text-chilli underline">
          {t(lang, "navHome")}
        </Link>
      </div>
    );
  }

  const factor = servings / recipe.baseServings;
  const per = recipe.nutrition.perServing;
  const shown = wholeDish ? totalsFor(per, servings) : per;
  const isSaved = saved.includes(recipe.slug);
  const other: Lang = lang === "en" ? "hi" : "en";
  const usesHing = recipe.groups.some((g) => g.items.some((i) => i.ing === "hing" && !i.optional));

  function toggleMissing(key: string) {
    setAdded(false);
    setMissing((m) => (m.includes(key) ? m.filter((k) => k !== key) : [...m, key]));
  }

  function addMissingToList() {
    if (!recipe) return;
    const items = recipe.groups.flatMap((g, gi) =>
      g.items
        .map((item, ii) => ({ item, key: `${gi}-${ii}` }))
        .filter(({ key }) => missing.includes(key))
        .map(({ item }) => {
          const ing = ingMap[item.ing];
          const label = ing ? tx(lang, ing.name) : item.rawName || item.ing;
          return {
            ing: item.ing,
            text: `${displayAmount(item, ing, factor, lang).text} ${label}`,
            group: ing?.group ?? "other",
            recipe: recipe.slug,
          };
        }),
    );
    setShopping((prev) => [...prev.filter((p) => !items.some((i) => i.ing === p.ing)), ...items]);
    setAdded(true);
  }

  async function share() {
    if (!recipe) return;
    const url = window.location.href;
    const text = `${tx(lang, recipe.title)}: ${tx(lang, recipe.description)}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: tx(lang, recipe.title), text, url });
      } catch {
        // cancelled
      }
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, "_blank", "noopener");
    }
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!recipe || !editReason.trim()) return;
    const stepsCopy = recipe.steps.map((s, idx) =>
      idx === editStepIdx ? { ...s, text: { ...s.text, [lang]: editStepText } } : s,
    );
    try {
      await createEditSuggestion(recipe.slug, {
        proposerId: user?.id ?? "",
        proposerName: user?.displayName ?? "",
        reason: editReason,
        after: {
          title: recipe.title,
          baseServings: editServings,
          groups: recipe.groups,
          steps: stepsCopy,
        },
      });
      setEditStatus(t(lang, "editSent"));
      setEditReason("");
      setEditOpen(false);
    } catch (err) {
      setEditStatus(err instanceof Error ? err.message : "Error");
    }
  }

  async function submitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!recipe) return;
    try {
      const res = await createReport(recipe.slug, {
        reporterId: user?.id ?? "",
        reporterName: user?.displayName ?? "",
        reason: reportReason,
        details: reportDetails,
      });
      setReportStatus(
        res.autoHidden
          ? `${t(lang, "reportSent")} (Hidden pending moderator review.)`
          : t(lang, "reportSent"),
      );
      setReportDetails("");
      setReportOpen(false);
    } catch (err) {
      setReportStatus(err instanceof Error ? err.message : "Error");
    }
  }

  return (
    <article className="pt-4 sm:pt-6 lg:pt-10">
      {/* 1. Editorial Masthead (5 / 7 split on desktop) */}
      <header className="grid items-center gap-8 border-b border-line pb-8 lg:grid-cols-12 lg:gap-12 lg:pb-12">
        <div className="order-2 min-w-0 lg:order-1 lg:col-span-5">
          <div className="flex flex-wrap items-center gap-2.5 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
            <DietDot type={recipe.diet.type} size={14} />
            <span>{tx(lang, recipe.region)}</span>
            {recipe.version && recipe.version > 1 && (
              <span className="rounded-full border border-line bg-paper px-2 py-0.5 text-[0.65rem]">
                v{recipe.version}
              </span>
            )}
            {recipe.autoTranslated && (
              <span className="rounded-full bg-turmeric-soft px-2 py-0.5 text-[0.65rem] text-ink">
                {t(lang, "autoTranslated")}
              </span>
            )}
          </div>

          <h1 className="mt-3 font-display text-[clamp(2.3rem,4.4vw,3.8rem)] leading-[1.05] text-ink">
            {tx(lang, recipe.title)}
          </h1>
          <p lang={other} className="mt-1 text-lg text-ink-soft">
            {tx(other, recipe.title)}
          </p>
          <p className="mt-4 max-w-[46ch] text-[1.05rem] leading-relaxed text-ink-soft">
            {tx(lang, recipe.description)}
          </p>

          {/* Meta row */}
          <dl className="mt-6 grid grid-cols-3 gap-4 border-y border-line py-4 text-sm">
            <div>
              <dt className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                {t(lang, "prep")}
              </dt>
              <dd className="font-mono-num mt-0.5 text-base font-semibold text-ink">
                {recipe.prepMin}m
              </dd>
            </div>
            <div>
              <dt className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                {t(lang, "cook")}
              </dt>
              <dd className="font-mono-num mt-0.5 text-base font-semibold text-ink">
                {recipe.cookMin}m
              </dd>
            </div>
            <div>
              <dt className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                {t(lang, "maxDifficulty")}
              </dt>
              <dd className="mt-1 text-sm font-semibold">
                <ChefHats level={recipe.difficulty} lang={lang} />
              </dd>
            </div>
          </dl>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
            <span>
              {t(lang, "by")} <strong className="font-semibold text-ink">{recipe.author}</strong>
            </span>
            <span className="font-mono-num">
              {recipe.ratingCount === 0
                ? t(lang, "noRatings")
                : `★ ${recipe.rating.toFixed(1)} (${recipe.ratingCount})`}
            </span>
            {recipe.sponsoredBy && (
              <span className="rounded-full bg-turmeric-soft px-2.5 py-0.5 text-xs font-semibold text-ink">
                {t(lang, "sponsoredBy")} {recipe.sponsoredBy}
              </span>
            )}
          </div>

          {recipe.sourceCredit && (
            <p className="mt-2 text-xs text-ink-soft">
              {t(lang, "sourceCredit")}:{" "}
              <a href={recipe.sourceCredit} target="_blank" rel="noreferrer" className="underline">
                {recipe.sourceCredit}
              </a>
            </p>
          )}

          {/* Badges */}
          <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
            {recipe.nutrition.highProtein && (
              <span className="rounded-full bg-leaf-soft px-3 py-1 text-leaf">
                {t(lang, "filterProtein")}
              </span>
            )}
            {recipe.diet.jain && (
              <span className="rounded-full bg-leaf-soft px-3 py-1 text-leaf">
                {t(lang, "filterJain")}
              </span>
            )}
            {!recipe.diet.jain && recipe.diet.noOnionGarlic && (
              <span className="rounded-full bg-leaf-soft px-3 py-1 text-leaf">
                {t(lang, "filterNoOG")}
              </span>
            )}
            {recipe.diet.vegan && (
              <span className="rounded-full bg-leaf-soft px-3 py-1 text-leaf">
                {t(lang, "badgeVegan")}
              </span>
            )}
            {recipe.diet.allergens.map((a) => (
              <span key={a} className="rounded-full border border-chilli/30 bg-chilli-soft/70 px-3 py-1 text-chilli">
                {t(lang, "badgeContains")}: {t(lang, `a_${a}` as StringKey)}
              </span>
            ))}
          </div>

          {/* Primary Actions */}
          <div className="no-print mt-6 flex flex-wrap gap-2.5">
            <Link
              to={href(lang, `/recipe/${recipe.slug}/cook?servings=${servings}`)}
              className="press-tactile hidden h-12 items-center justify-center gap-2 rounded-full bg-chilli px-7 text-sm font-semibold text-paper hover:bg-[#9c3120] lg:inline-flex"
            >
              <Icon name="pot" size={18} />
              {t(lang, "startCooking")}
            </Link>
            <button
              type="button"
              aria-pressed={isSaved}
              onClick={() =>
                setSaved((prev) =>
                  prev.includes(recipe.slug)
                    ? prev.filter((s) => s !== recipe.slug)
                    : [...prev, recipe.slug],
                )
              }
              className={`press-tactile flex h-12 flex-1 items-center justify-center gap-2 rounded-full border px-5 text-sm font-semibold lg:flex-initial ${
                isSaved
                  ? "border-chilli bg-chilli-soft text-chilli"
                  : "border-line-strong bg-paper text-ink hover:border-ink"
              }`}
            >
              <Icon name="heart" filled={isSaved} size={17} />
              {t(lang, isSaved ? "saved" : "save")}
            </button>
            <button
              type="button"
              onClick={share}
              className="press-tactile flex h-12 flex-1 items-center justify-center gap-2 rounded-full border border-line-strong bg-paper px-5 text-sm font-semibold hover:border-ink lg:flex-initial"
            >
              <Icon name="share" size={17} />
              {t(lang, "share")}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              aria-label={t(lang, "printView")}
              className="press-tactile flex h-12 w-12 items-center justify-center rounded-full border border-line-strong bg-paper hover:border-ink"
            >
              <Icon name="printer" size={17} />
            </button>
          </div>
        </div>

        {/* Masthead Studio Photo */}
        <div className="order-1 min-w-0 overflow-hidden rounded-[1.75rem] border border-line bg-cream-deep lg:order-2 lg:col-span-7">
          <DishArt recipe={recipe} className="aspect-[16/10] w-full" priority />
        </div>
      </header>

      {/* 2. Two-Column Monograph Split */}
      <div className="mt-8 grid gap-10 lg:mt-12 lg:grid-cols-12 lg:gap-12">
        {/* Sticky Left Rail: Servings, Nutrition Atelier, Ingredients, Utensils */}
        <aside className="min-w-0 space-y-8 lg:col-span-5 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:pr-1 lg:self-start">
          {/* Servings Control */}
          <section className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                  {t(lang, "cookingFor")}
                </p>
                <p className="font-mono-num mt-0.5 text-2xl font-semibold text-ink">
                  {servings}{" "}
                  <span className="font-sans text-base font-normal text-ink-soft">
                    {t(lang, servings === 1 ? "person" : "people")}
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={t(lang, "fewer")}
                  onClick={() => setServings((s) => Math.max(1, s - 1))}
                  className="press-tactile flex h-11 w-11 items-center justify-center rounded-full border border-line-strong bg-cream hover:border-ink"
                >
                  <Icon name="minus" size={18} />
                </button>
                <button
                  type="button"
                  aria-label={t(lang, "more")}
                  onClick={() => setServings((s) => Math.min(20, s + 1))}
                  className="press-tactile flex h-11 w-11 items-center justify-center rounded-full border border-line-strong bg-cream hover:border-ink"
                >
                  <Icon name="plus" size={18} />
                </button>
              </div>
            </div>
            {servings >= recipe.baseServings * 2 && (
              <p className="mt-3 rounded-xl bg-turmeric-soft px-3.5 py-2.5 text-sm text-ink">
                {t(lang, "scaleNoteLarge")}
              </p>
            )}
          </section>

          {/* Visual Nutrition Atelier */}
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-2xl text-ink">{t(lang, "nutrition")}</h2>
              {!recipe.nutrition.nutritionPending && (
                <div className="flex rounded-full border border-line bg-paper p-0.5 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setWholeDish(false)}
                    className={`rounded-full px-3 py-1 transition-colors ${
                      !wholeDish ? "bg-ink text-cream" : "text-ink-soft"
                    }`}
                  >
                    {t(lang, "perPersonTab")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setWholeDish(true)}
                    className={`rounded-full px-3 py-1 transition-colors ${
                      wholeDish ? "bg-ink text-cream" : "text-ink-soft"
                    }`}
                  >
                    {t(lang, "wholeDishTab")}
                  </button>
                </div>
              )}
            </div>

            {recipe.nutrition.nutritionPending ? (
              <div className="rounded-[var(--radius-card)] border border-turmeric/40 bg-turmeric-soft p-5">
                <p className="font-semibold text-ink">{t(lang, "nutritionPending")}</p>
                <p className="mt-1 text-sm text-ink-soft">{t(lang, "nutritionPendingSub")}</p>
              </div>
            ) : (
              <div className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
                <div className="flex items-center gap-5">
                  <MacroRing
                    protein={shown.protein}
                    carbs={shown.carbs}
                    fat={shown.fat}
                    kcal={shown.kcal}
                  />
                  <div className="flex-1 space-y-2.5 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-ink-soft">
                        <span className="h-2 w-2 rounded-full bg-leaf" />
                        {t(lang, "n_protein")}
                      </span>
                      <span className="font-mono-num font-semibold text-ink">
                        {fmtNutrient("protein", shown.protein)} g
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-ink-soft">
                        <span className="h-2 w-2 rounded-full bg-turmeric" />
                        {t(lang, "n_carbs")}
                      </span>
                      <span className="font-mono-num font-semibold text-ink">
                        {fmtNutrient("carbs", shown.carbs)} g
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-ink-soft">
                        <span className="h-2 w-2 rounded-full bg-chilli" />
                        {t(lang, "n_fat")}
                      </span>
                      <span className="font-mono-num font-semibold text-ink">
                        {fmtNutrient("fat", shown.fat)} g
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setFullNutrition((v) => !v)}
                  className="mt-4 flex w-full items-center justify-center gap-1.5 border-t border-line pt-3 text-xs font-semibold uppercase tracking-[0.1em] text-chilli hover:underline"
                >
                  {t(lang, fullNutrition ? "hideFullNutrition" : "seeFullNutrition")}
                  <Icon
                    name="chevron-down"
                    size={15}
                    className={`transition-transform ${fullNutrition ? "rotate-180" : ""}`}
                  />
                </button>

                {fullNutrition && (
                  <dl className="mt-2 divide-y divide-line text-sm">
                    {NUTRIENT_KEYS.map((k) => {
                      const pct = Math.min(100, Math.round((shown[k] / (dailyRef[k] || 1)) * 100));
                      return (
                        <div key={k} className="py-2">
                          <div className="flex items-center justify-between">
                            <dt className="text-ink-soft">{t(lang, `n_${k}` as StringKey)}</dt>
                            <dd className="font-mono-num text-ink">
                              <span className="font-semibold">
                                {fmtNutrient(k, shown[k])} {UNITS[k]}
                              </span>
                              {!wholeDish && (
                                <span className="ml-2 text-xs text-ink-soft">{pct}%</span>
                              )}
                            </dd>
                          </div>
                          {!wholeDish && (
                            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-cream-deep">
                              <div className="h-full rounded-full bg-ink/70" style={{ width: `${pct}%` }} />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </dl>
                )}

                <p className="mt-3 text-xs leading-relaxed text-ink-soft">
                  {t(lang, "nutritionNote")} {t(lang, "salt_note")}
                </p>
              </div>
            )}
          </section>

          {/* Ingredients Ledger */}
          <section>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl text-ink">{t(lang, "ingredients")}</h2>
              <div className="flex shrink-0 rounded-full border border-line bg-paper p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setShowGrams(false)}
                  className={`rounded-full px-3 py-1 transition-colors ${
                    !showGrams ? "bg-ink text-cream" : "text-ink-soft"
                  }`}
                >
                  {t(lang, "unitKitchen")}
                </button>
                <button
                  type="button"
                  onClick={() => setShowGrams(true)}
                  className={`rounded-full px-3 py-1 transition-colors ${
                    showGrams ? "bg-ink text-cream" : "text-ink-soft"
                  }`}
                >
                  {t(lang, "unitGrams")}
                </button>
              </div>
            </div>
            <p className="mt-1 text-xs text-ink-soft">
              {t(lang, "missingCheckHint")} {t(lang, "unitMeasuresTip")}
            </p>
            {usesHing && (
              <p className="mt-1 text-xs font-medium text-ink-soft">{t(lang, "hingWarning")}</p>
            )}

            {unitTip && (
              <div className="mt-3 flex items-center justify-between rounded-xl border border-turmeric/40 bg-turmeric-soft px-3.5 py-2 text-sm">
                <span>{unitTip}</span>
                <button type="button" onClick={() => setUnitTip(null)} aria-label={t(lang, "close")}>
                  <Icon name="x" size={16} />
                </button>
              </div>
            )}

            <div className="mt-4 space-y-5">
              {recipe.groups.map((g, gi) => (
                <div key={gi}>
                  <h3 className="mb-2 text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
                    {tx(lang, g.name)}
                  </h3>
                  <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-line bg-paper">
                    {g.items.map((item, ii) => {
                      const key = `${gi}-${ii}`;
                      const ing = ingMap[item.ing];
                      const amt = displayAmount(item, ing, factor, lang);
                      const isMissing = missing.includes(key);
                      const ml = mlPer[item.unit];
                      return (
                        <li
                          key={key}
                          className={`px-4 py-3 ${item.flagged ? "bg-turmeric-soft/60" : ""}`}
                        >
                          <div className="flex items-start gap-3">
                            <input
                              type="checkbox"
                              checked={isMissing}
                              onChange={() => toggleMissing(key)}
                              aria-label={ing ? tx(lang, ing.name) : item.rawName || item.ing}
                              className="mt-1 h-4.5 w-4.5 shrink-0 accent-leaf"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-baseline gap-x-2">
                                <span className="font-mono-num text-[0.95rem] font-semibold text-ink">
                                  {showGrams ? (
                                    gramsText(amt.grams, lang)
                                  ) : ml ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setUnitTip(
                                          lang === "en"
                                            ? `1 ${item.unit} = ${ml} ml on Phodni Diaries.`
                                            : `फोडणी डायरीज़ पर 1 ${item.unit} = ${ml} मि.ली.`,
                                        )
                                      }
                                      className="underline decoration-dotted underline-offset-4 hover:text-chilli"
                                    >
                                      {amt.text}
                                      {amt.approx && <span className="text-turmeric">*</span>}
                                    </button>
                                  ) : (
                                    <>
                                      {amt.text}
                                      {amt.approx && <span className="text-turmeric">*</span>}
                                    </>
                                  )}
                                </span>
                                <span
                                  className={`text-[0.98rem] ${
                                    isMissing ? "text-ink-soft line-through decoration-chilli" : "text-ink"
                                  }`}
                                >
                                  {ing ? tx(lang, ing.name) : item.rawName || item.ing}
                                </span>
                              </div>
                              {(item.note || item.toTaste || item.optional) && (
                                <p className="text-xs text-ink-soft">
                                  {item.note && <span>{tx(lang, item.note)}</span>}
                                  {item.toTaste && (
                                    <span>
                                      {item.note ? " · " : ""}
                                      {t(lang, "toTaste")}
                                    </span>
                                  )}
                                  {item.optional && (
                                    <span>
                                      {item.note || item.toTaste ? " · " : ""}
                                      {t(lang, "optional")}
                                    </span>
                                  )}
                                </p>
                              )}
                              {item.sub && (
                                <button
                                  type="button"
                                  onClick={() => setOpenSub(openSub === key ? null : key)}
                                  className="mt-1 text-xs font-semibold text-leaf hover:underline"
                                  aria-expanded={openSub === key}
                                >
                                  {t(lang, "substitute")}
                                  {openSub === key ? `: ${tx(lang, item.sub)}` : " →"}
                                </button>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>

            {!showGrams &&
              recipe.groups.some((g) =>
                g.items.some((i) => displayAmount(i, ingMap[i.ing], factor, lang).approx),
              ) && (
                <p className="mt-2 text-xs text-ink-soft">
                  <span className="text-turmeric">*</span> {t(lang, "approxNote")}
                </p>
              )}

            {missing.length > 0 && (
              <button
                type="button"
                onClick={addMissingToList}
                className="no-print press-tactile mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-leaf text-sm font-semibold text-paper hover:bg-[#26592e]"
              >
                <Icon name={added ? "check" : "cart"} size={18} />
                {t(lang, added ? "addedToList" : "addToList")}
              </button>
            )}
          </section>

          {/* Utensils */}
          <section className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
            <h2 className="text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
              {t(lang, "utensils")}
            </h2>
            <ul className="mt-3 space-y-2 text-[0.95rem] text-ink">
              {recipe.utensils.map((u, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-chilli" />
                  <span>{tx(lang, u)}</span>
                </li>
              ))}
            </ul>
          </section>
        </aside>

        {/* Right Scrollable Culinary Column */}
        <div className="min-w-0 space-y-10 lg:col-span-7">
          {/* Before You Start (Mise en place) */}
          <section className="rounded-[var(--radius-card)] border border-turmeric/35 bg-turmeric-soft/75 p-6">
            <p className="text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
              {lang === "en" ? "Mise en place" : "तैयारी"}
            </p>
            <h2 className="mt-1 font-display text-2xl text-ink">{t(lang, "beforeYouStart")}</h2>
            <ul className="mt-4 space-y-3">
              {recipe.beforeYouStart.map((b, i) => (
                <li key={i}>
                  <label className="flex cursor-pointer items-start gap-3">
                    <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-leaf" />
                    <span className="leading-relaxed text-ink">{tx(lang, b)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </section>

          <AdSlot lang={lang} placement="recipe_after_ingredients" compact />

          {/* Editorial Numbered Steps */}
          <section>
            <div className="flex items-baseline justify-between border-b border-line pb-3">
              <h2 className="font-display text-3xl text-ink">{t(lang, "steps")}</h2>
              <span className="font-mono-num text-xs text-ink-soft">
                {recipe.steps.length} {lang === "en" ? "steps" : "चरण"}
              </span>
            </div>

            <ol className="divide-y divide-line">
              {recipe.steps.map((s, i) => (
                <li key={i} className="py-7">
                  <div className="flex items-start gap-5 sm:gap-7">
                    <span className="font-display shrink-0 text-4xl leading-none text-chilli/85 sm:text-5xl">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0 flex-1 max-w-[65ch]">
                      <p className="text-[1.12rem] leading-relaxed text-ink">{tx(lang, s.text)}</p>
                      {s.look && (
                        <p className="mt-3 rounded-xl border border-leaf/25 bg-leaf-soft px-3.5 py-2.5 text-sm text-ink">
                          <span className="font-semibold text-leaf">{t(lang, "shouldLookLike")} </span>
                          {tx(lang, s.look)}
                        </p>
                      )}
                      {s.safety && (
                        <p className="mt-2.5 rounded-xl border border-chilli/25 bg-chilli-soft px-3.5 py-2.5 text-sm text-chilli">
                          <span className="font-semibold">{t(lang, "safetyNote")}: </span>
                          {tx(lang, s.safety)}
                        </p>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <AdSlot lang={lang} placement="recipe_before_community" compact />

          {/* Community Section */}
          <section className="rounded-[var(--radius-card)] border border-line bg-paper p-6">
            <h2 className="font-display text-2xl text-ink">{t(lang, "community")}</h2>
            {editStatus && (
              <p className="mt-3 rounded-xl bg-leaf-soft px-3.5 py-2.5 text-sm font-semibold text-leaf">
                {editStatus}
              </p>
            )}
            {reportStatus && (
              <p className="mt-3 rounded-xl bg-turmeric-soft px-3.5 py-2.5 text-sm font-semibold text-ink">
                {reportStatus}
              </p>
            )}

            <div className="no-print mt-4 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (requireAuth(() => setEditOpen(true))) setEditOpen(true);
                }}
                className="press-tactile flex h-11 items-center gap-2 rounded-full border border-line-strong bg-cream px-5 text-sm font-semibold hover:border-ink"
              >
                <Icon name="edit" size={16} />
                {t(lang, "suggestEdit")}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (requireAuth(() => setReportOpen(true))) setReportOpen(true);
                }}
                className="press-tactile flex h-11 items-center gap-2 rounded-full border border-line-strong bg-cream px-5 text-sm font-semibold text-chilli hover:border-chilli"
              >
                <Icon name="flag" size={16} />
                {t(lang, "reportRecipe")}
              </button>
            </div>

            {ratings.length > 0 && (
              <div className="mt-6 border-t border-line pt-5">
                <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">
                  {t(lang, "recentRatings")}
                </h3>
                <ul className="mt-3 space-y-3">
                  {ratings.map((rt, idx) => (
                    <li key={idx} className="rounded-xl border border-line bg-cream p-3.5 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-ink">{rt.userName}</span>
                        <span className="font-mono-num text-turmeric">{"★".repeat(rt.stars)}</span>
                      </div>
                      {rt.note && <p className="mt-1.5 text-ink-soft">{rt.note}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Mobile Fixed Thumb-Zone Cook Mode CTA */}
      <div className="h-24 lg:hidden" />
      <div className="no-print fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 mx-auto max-w-md px-4 lg:hidden">
        <Link
          to={href(lang, `/recipe/${recipe.slug}/cook?servings=${servings}`)}
          className="press-tactile flex h-14 items-center justify-center gap-2 rounded-full bg-chilli text-base font-bold text-paper shadow-xl"
        >
          <Icon name="pot" size={21} />
          {t(lang, "startCooking")}
        </Link>
      </div>

      {/* Suggest Edit Drawer */}
      {editOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/55 p-0 sm:items-center sm:p-4"
          onClick={() => setEditOpen(false)}
        >
          <form
            onSubmit={submitEdit}
            onClick={(e) => e.stopPropagation()}
            className="reveal w-full max-w-md rounded-t-3xl bg-cream p-6 shadow-2xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl">{t(lang, "suggestEdit")}</h2>
              <button type="button" onClick={() => setEditOpen(false)} aria-label={t(lang, "close")}>
                <Icon name="x" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <label className="block text-sm font-semibold">
                {t(lang, "cookingFor")}
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={editServings}
                  onChange={(e) => setEditServings(Number(e.target.value) || 1)}
                  className="font-mono-num mt-1 h-11 w-full rounded-xl border border-line bg-paper px-3"
                />
              </label>
              <label className="block text-sm font-semibold">
                {t(lang, "steps")}
                <select
                  value={editStepIdx}
                  onChange={(e) => {
                    const idx = Number(e.target.value);
                    setEditStepIdx(idx);
                    setEditStepText(recipe.steps[idx]?.text[lang] ?? "");
                  }}
                  className="mt-1 h-11 w-full rounded-xl border border-line bg-paper px-3"
                >
                  {recipe.steps.map((_, i) => (
                    <option key={i} value={i}>
                      {t(lang, "stepOf").replace("{i}", String(i + 1)).replace("{n}", String(recipe.steps.length))}
                    </option>
                  ))}
                </select>
              </label>
              <textarea
                rows={3}
                value={editStepText}
                onChange={(e) => setEditStepText(e.target.value)}
                className="w-full rounded-xl border border-line bg-paper p-3 text-sm"
              />
              <input
                type="text"
                required
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder={t(lang, "editReasonPlaceholder")}
                className="h-11 w-full rounded-xl border border-line bg-paper px-3 text-sm"
              />
            </div>
            <button
              type="submit"
              className="press-tactile mt-5 h-12 w-full rounded-full bg-leaf font-bold text-paper"
            >
              {t(lang, "submitEdit")}
            </button>
          </form>
        </div>
      )}

      {/* Report Modal */}
      {reportOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/55 p-0 sm:items-center sm:p-4"
          onClick={() => setReportOpen(false)}
        >
          <form
            onSubmit={submitReport}
            onClick={(e) => e.stopPropagation()}
            className="reveal w-full max-w-md rounded-t-3xl bg-cream p-6 shadow-2xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl">{t(lang, "reportRecipe")}</h2>
              <button type="button" onClick={() => setReportOpen(false)} aria-label={t(lang, "close")}>
                <Icon name="x" />
              </button>
            </div>
            <div className="mt-4 space-y-2">
              {(
                [
                  ["unsafe", "reportReasonUnsafe"],
                  ["wrong_nutrition", "reportReasonNutrition"],
                  ["copied", "reportReasonCopied"],
                  ["offensive", "reportReasonOffensive"],
                  ["spam", "reportReasonSpam"],
                ] as const
              ).map(([val, key]) => (
                <label
                  key={val}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 ${
                    reportReason === val ? "border-chilli bg-chilli-soft" : "border-line bg-paper"
                  }`}
                >
                  <input
                    type="radio"
                    name="reportReason"
                    checked={reportReason === val}
                    onChange={() => setReportReason(val)}
                    className="accent-chilli"
                  />
                  <span className="font-semibold">{t(lang, key)}</span>
                </label>
              ))}
              <textarea
                rows={2}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder={t(lang, "reportDetails")}
                className="w-full rounded-xl border border-line bg-paper p-3 text-sm"
              />
            </div>
            <button
              type="submit"
              className="press-tactile mt-5 h-12 w-full rounded-full bg-chilli font-bold text-paper"
            >
              {t(lang, "sendReport")}
            </button>
          </form>
        </div>
      )}
    </article>
  );
}

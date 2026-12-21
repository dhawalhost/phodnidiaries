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

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 px-4">
      <h2 className="text-xl font-bold">{title}</h2>
      <div className="mt-2">{children}</div>
    </section>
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
      <div className="px-4 pt-6">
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

  const macroKcal = { protein: per.protein * 4, carbs: per.carbs * 4, fat: per.fat * 9 };
  const macroTotal = macroKcal.protein + macroKcal.carbs + macroKcal.fat || 1;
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
      idx === editStepIdx
        ? { ...s, text: { ...s.text, [lang]: editStepText } }
        : s,
    );
    try {
      await createEditSuggestion(recipe.slug, {
        proposerId: user.id,
        proposerName: user.name,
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
        reporterId: user.id,
        reporterName: user.name,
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
    <article>
      {/* 1. Header */}
      <DishArt recipe={recipe} className="block aspect-[20/11] w-full" />
      <div className="px-4 pt-4">
        <div className="flex items-start gap-2">
          <span className="mt-2.5">
            <DietDot type={recipe.diet.type} size={18} />
          </span>
          <div className="flex-1">
            <h1 className="font-display text-[2rem] leading-tight">{tx(lang, recipe.title)}</h1>
            <p lang={other} className="text-ink-soft">
              {tx(other, recipe.title)}
            </p>
          </div>
        </div>
        <p className="mt-2">{tx(lang, recipe.description)}</p>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[0.95rem] text-ink-soft">
          <span>{tx(lang, recipe.region)}</span>
          <span>
            {t(lang, "prep")} {recipe.prepMin} {t(lang, "min")} · {t(lang, "cook")} {recipe.cookMin} {t(lang, "min")}
          </span>
          <ChefHats level={recipe.difficulty} lang={lang} />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.95rem] text-ink-soft">
          <span>
            {t(lang, "by")} {recipe.author}
          </span>
          <span>{recipe.ratingCount === 0 ? t(lang, "noRatings") : `★ ${recipe.rating.toFixed(1)} (${recipe.ratingCount})`}</span>
          {recipe.version && recipe.version > 1 && (
            <span className="rounded-full bg-cream px-2 py-0.5 text-xs font-semibold border border-line">
              {t(lang, "versionLabel")} {recipe.version}
            </span>
          )}
          {recipe.autoTranslated && (
            <span className="rounded-full bg-turmeric-soft px-2 py-0.5 text-xs font-semibold text-ink">
              {t(lang, "autoTranslated")}
            </span>
          )}
          {recipe.sponsoredBy && (
            <span className="rounded-full bg-turmeric-soft px-2 py-0.5 text-xs font-bold text-ink">
              {t(lang, "sponsoredBy")} {recipe.sponsoredBy}
            </span>
          )}
        </div>
        {recipe.sourceCredit && (
          <p className="mt-1 text-xs text-ink-soft">
            {t(lang, "sourceCredit")}:{" "}
            <a href={recipe.sourceCredit} target="_blank" rel="noreferrer" className="underline">
              {recipe.sourceCredit}
            </a>
          </p>
        )}

        <div className="no-print mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={isSaved}
            onClick={() =>
              setSaved((prev) =>
                prev.includes(recipe.slug) ? prev.filter((s) => s !== recipe.slug) : [...prev, recipe.slug],
              )
            }
            className={`flex h-11 flex-1 items-center justify-center gap-2 rounded-full border font-semibold ${
              isSaved ? "border-chilli bg-chilli-soft text-chilli" : "border-line bg-paper"
            }`}
          >
            <Icon name="heart" filled={isSaved} />
            {t(lang, isSaved ? "saved" : "save")}
          </button>
          <button
            type="button"
            onClick={share}
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full border border-line bg-paper font-semibold"
          >
            <Icon name="share" />
            {t(lang, "share")}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            aria-label={t(lang, "printView")}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-paper"
          >
            <Icon name="printer" size={18} />
          </button>
        </div>
      </div>

      {/* 2. Servings */}
      <section className="mt-6 px-4">
        <div className="flex items-center justify-between rounded-[var(--radius-card)] border border-line bg-paper p-3">
          <div>
            <p className="text-sm text-ink-soft">{t(lang, "cookingFor")}</p>
            <p className="text-xl font-bold tabular-nums">
              {servings} {t(lang, servings === 1 ? "person" : "people")}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={t(lang, "fewer")}
              onClick={() => setServings((s) => Math.max(1, s - 1))}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-cream"
            >
              <Icon name="minus" />
            </button>
            <button
              type="button"
              aria-label={t(lang, "more")}
              onClick={() => setServings((s) => Math.min(20, s + 1))}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-cream"
            >
              <Icon name="plus" />
            </button>
          </div>
        </div>
        {servings >= recipe.baseServings * 2 && (
          <p className="mt-2 rounded-xl bg-turmeric-soft px-3 py-2 text-sm text-ink">
            {t(lang, "scaleNoteLarge")}
          </p>
        )}
      </section>

      {/* 3. Nutrition */}
      <Section title={t(lang, "nutrition")}>
        {recipe.nutrition.nutritionPending ? (
          <div className="rounded-[var(--radius-card)] border border-turmeric bg-turmeric-soft p-4">
            <p className="font-bold">{t(lang, "nutritionPending")}</p>
            <p className="mt-1 text-sm text-ink-soft">{t(lang, "nutritionPendingSub")}</p>
          </div>
        ) : (
          <div className="rounded-[var(--radius-card)] border border-line bg-paper p-4">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <span className="font-display text-4xl tabular-nums">{fmtNutrient("kcal", shown.kcal)}</span>
                <span className="ml-1.5 text-ink-soft">
                  {t(lang, "kcal")} · {wholeDish ? t(lang, "wholeDishTab") : t(lang, "perPerson")}
                </span>
              </div>
              <div className="flex rounded-full border border-line bg-cream p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setWholeDish(false)}
                  className={`rounded-full px-2.5 py-1 ${!wholeDish ? "bg-ink text-cream" : ""}`}
                >
                  {t(lang, "perPersonTab")}
                </button>
                <button
                  type="button"
                  onClick={() => setWholeDish(true)}
                  className={`rounded-full px-2.5 py-1 ${wholeDish ? "bg-ink text-cream" : ""}`}
                >
                  {t(lang, "wholeDishTab")}
                </button>
              </div>
            </div>

            <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-cream" aria-hidden="true">
              <div style={{ width: `${(macroKcal.protein / macroTotal) * 100}%` }} className="bg-leaf" />
              <div style={{ width: `${(macroKcal.carbs / macroTotal) * 100}%` }} className="bg-turmeric" />
              <div style={{ width: `${(macroKcal.fat / macroTotal) * 100}%` }} className="bg-chilli" />
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
              <div>
                <span className="block font-bold tabular-nums text-leaf">{fmtNutrient("protein", shown.protein)} g</span>
                <span className="text-ink-soft">{t(lang, "n_protein")}</span>
              </div>
              <div>
                <span className="block font-bold tabular-nums text-ink">{fmtNutrient("carbs", shown.carbs)} g</span>
                <span className="text-ink-soft">{t(lang, "n_carbs")}</span>
              </div>
              <div>
                <span className="block font-bold tabular-nums text-chilli">{fmtNutrient("fat", shown.fat)} g</span>
                <span className="text-ink-soft">{t(lang, "n_fat")}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setFullNutrition((v) => !v)}
              className="mt-3 flex w-full items-center justify-center gap-1 border-t border-line pt-2.5 text-sm font-semibold text-chilli"
            >
              {t(lang, fullNutrition ? "hideFullNutrition" : "seeFullNutrition")}
              <Icon name="chevron-down" size={16} className={fullNutrition ? "rotate-180" : ""} />
            </button>

            {fullNutrition && (
              <dl className="mt-2 divide-y divide-line text-sm">
                {NUTRIENT_KEYS.map((k) => {
                  const pct = Math.round((shown[k] / (dailyRef[k] || 1)) * 100);
                  return (
                    <div key={k} className="flex items-center justify-between py-1.5">
                      <dt>{t(lang, `n_${k}` as StringKey)}</dt>
                      <dd className="tabular-nums">
                        <span className="font-semibold">
                          {fmtNutrient(k, shown[k])} {UNITS[k]}
                        </span>
                        {!wholeDish && <span className="ml-2 text-xs text-ink-soft">{pct}%</span>}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            )}

            <p className="mt-3 text-xs text-ink-soft">
              {t(lang, "nutritionNote")} {t(lang, "salt_note")}
            </p>
          </div>
        )}
      </Section>

      {/* 4. Badges */}
      <div className="mt-4 flex flex-wrap gap-2 px-4 text-sm font-semibold">
        {recipe.nutrition.highProtein && (
          <span className="rounded-full bg-leaf-soft px-3 py-1 text-leaf">{t(lang, "filterProtein")}</span>
        )}
        {recipe.diet.jain && (
          <span className="rounded-full bg-leaf-soft px-3 py-1 text-leaf">{t(lang, "filterJain")}</span>
        )}
        {!recipe.diet.jain && recipe.diet.noOnionGarlic && (
          <span className="rounded-full bg-leaf-soft px-3 py-1 text-leaf">{t(lang, "filterNoOG")}</span>
        )}
        {recipe.diet.vegan && (
          <span className="rounded-full bg-leaf-soft px-3 py-1 text-leaf">{t(lang, "badgeVegan")}</span>
        )}
        {recipe.diet.allergens.map((a) => (
          <span key={a} className="rounded-full bg-turmeric-soft px-3 py-1 text-ink">
            {t(lang, "badgeContains")}: {t(lang, `a_${a}` as StringKey)}
          </span>
        ))}
        {usesHing && (
          <p className="w-full text-xs font-normal text-ink-soft">{t(lang, "hingWarning")}</p>
        )}
      </div>

      {/* 5. Ingredients */}
      <Section title={t(lang, "ingredients")}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-xs text-ink-soft">{t(lang, "missingCheckHint")}</p>
          <div className="flex shrink-0 rounded-full border border-line bg-paper p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setShowGrams(false)}
              className={`rounded-full px-2.5 py-1 ${!showGrams ? "bg-ink text-cream" : ""}`}
            >
              {t(lang, "unitKitchen")}
            </button>
            <button
              type="button"
              onClick={() => setShowGrams(true)}
              className={`rounded-full px-2.5 py-1 ${showGrams ? "bg-ink text-cream" : ""}`}
            >
              {t(lang, "unitGrams")}
            </button>
          </div>
        </div>
        <p className="mb-2 text-xs text-ink-soft">{t(lang, "unitMeasuresTip")}</p>
        {unitTip && (
          <div className="mb-3 flex items-center justify-between rounded-xl bg-turmeric-soft px-3 py-2 text-sm">
            <span>{unitTip}</span>
            <button type="button" onClick={() => setUnitTip(null)} aria-label={t(lang, "close")}>
              <Icon name="x" size={16} />
            </button>
          </div>
        )}

        {recipe.groups.map((g, gi) => (
          <div key={gi} className="mb-4">
            <h3 className="mb-1.5 text-sm font-bold uppercase tracking-wide text-ink-soft">{tx(lang, g.name)}</h3>
            <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-line bg-paper">
              {g.items.map((item, ii) => {
                const key = `${gi}-${ii}`;
                const ing = ingMap[item.ing];
                const amt = displayAmount(item, ing, factor, lang);
                const isMissing = missing.includes(key);
                const ml = mlPer[item.unit];
                return (
                  <li key={key} className={`px-3 py-2.5 ${item.flagged ? "bg-turmeric-soft/60" : ""}`}>
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={isMissing}
                        onChange={() => toggleMissing(key)}
                        aria-label={ing ? tx(lang, ing.name) : item.rawName || item.ing}
                        className="mt-1 h-5 w-5 shrink-0 accent-leaf"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="font-bold tabular-nums">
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
                                className="underline decoration-dotted underline-offset-2"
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
                          <span className={isMissing ? "line-through decoration-chilli" : ""}>
                            {ing ? tx(lang, ing.name) : item.rawName || item.ing}
                          </span>
                        </div>
                        <div className="text-sm text-ink-soft">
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
                        </div>
                        {item.sub && (
                          <button
                            type="button"
                            onClick={() => setOpenSub(openSub === key ? null : key)}
                            className="mt-0.5 text-sm font-semibold text-leaf"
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
        {!showGrams &&
          recipe.groups.some((g) => g.items.some((i) => displayAmount(i, ingMap[i.ing], factor, lang).approx)) && (
            <p className="mt-2 text-xs text-ink-soft">
              <span className="text-turmeric">*</span> {t(lang, "approxNote")}
            </p>
          )}
        {missing.length > 0 && (
          <button
            type="button"
            onClick={addMissingToList}
            className="no-print mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-leaf font-semibold text-cream"
          >
            <Icon name={added ? "check" : "cart"} />
            {t(lang, added ? "addedToList" : "addToList")}
          </button>
        )}
      </Section>

      {/* 6. Utensils */}
      <Section title={t(lang, "utensils")}>
        <ul className="list-disc space-y-1 pl-5">
          {recipe.utensils.map((u, i) => (
            <li key={i}>{tx(lang, u)}</li>
          ))}
        </ul>
      </Section>

      {/* 7. Ad slot 1 */}
      <div className="mt-6 px-4">
        <AdSlot lang={lang} compact />
      </div>

      {/* 8. Before you start */}
      <Section title={t(lang, "beforeYouStart")}>
        <ul className="space-y-2">
          {recipe.beforeYouStart.map((b, i) => (
            <li key={i}>
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-leaf" />
                <span>{tx(lang, b)}</span>
              </label>
            </li>
          ))}
        </ul>
      </Section>

      {/* 9. Steps preview */}
      <Section title={t(lang, "steps")}>
        <ol className="space-y-3">
          {recipe.steps.map((s, i) => (
            <li key={i} className="flex gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-bold text-cream">
                {i + 1}
              </span>
              <span>{tx(lang, s.text)}</span>
            </li>
          ))}
        </ol>
      </Section>

      {/* 10. Ad slot 2 */}
      <div className="mt-6 px-4">
        <AdSlot lang={lang} compact />
      </div>

      {/* 11. Community */}
      <Section title={t(lang, "community")}>
        {editStatus && (
          <p className="mb-3 rounded-xl bg-leaf-soft px-3 py-2 text-sm font-semibold text-leaf">{editStatus}</p>
        )}
        {reportStatus && (
          <p className="mb-3 rounded-xl bg-turmeric-soft px-3 py-2 text-sm font-semibold text-ink">{reportStatus}</p>
        )}

        <div className="no-print flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              if (requireAuth(() => setEditOpen(true))) setEditOpen(true);
            }}
            className="flex h-10 items-center gap-1.5 rounded-full border border-line bg-paper px-4 font-semibold"
          >
            <Icon name="edit" size={16} />
            {t(lang, "suggestEdit")}
          </button>
          <button
            type="button"
            onClick={() => {
              if (requireAuth(() => setReportOpen(true))) setReportOpen(true);
            }}
            className="flex h-10 items-center gap-1.5 rounded-full border border-line bg-paper px-4 font-semibold text-chilli"
          >
            <Icon name="flag" size={16} />
            {t(lang, "reportRecipe")}
          </button>
        </div>

        {ratings.length > 0 && (
          <div className="mt-4">
            <h3 className="text-sm font-bold text-ink-soft">{t(lang, "recentRatings")}</h3>
            <ul className="mt-2 space-y-2">
              {ratings.map((rt, idx) => (
                <li key={idx} className="rounded-xl border border-line bg-paper p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{rt.userName}</span>
                    <span className="text-turmeric">{"★".repeat(rt.stars)}</span>
                  </div>
                  {rt.note && <p className="mt-1 text-ink-soft">{rt.note}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      {/* Start cooking fixed button */}
      <div className="h-20" />
      <div className="no-print fixed inset-x-0 bottom-16 z-20 mx-auto max-w-md px-4 pb-[env(safe-area-inset-bottom)]">
        <Link
          to={href(lang, `/recipe/${recipe.slug}/cook?servings=${servings}`)}
          className="flex h-14 items-center justify-center gap-2 rounded-full bg-chilli text-lg font-bold text-cream shadow-lg"
        >
          <Icon name="pot" size={22} />
          {t(lang, "startCooking")}
        </Link>
      </div>

      {/* Suggest Edit Drawer */}
      {editOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50"
          onClick={() => setEditOpen(false)}
        >
          <form
            onSubmit={submitEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-cream p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl">{t(lang, "suggestEdit")}</h2>
              <button type="button" onClick={() => setEditOpen(false)} aria-label={t(lang, "close")}>
                <Icon name="x" />
              </button>
            </div>
            <div className="mt-3 space-y-3">
              <label className="block text-sm font-semibold">
                {t(lang, "cookingFor")}
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={editServings}
                  onChange={(e) => setEditServings(Number(e.target.value) || 1)}
                  className="mt-1 h-10 w-full rounded-xl border border-line bg-paper px-3"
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
                  className="mt-1 h-10 w-full rounded-xl border border-line bg-paper px-3"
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
            <button type="submit" className="mt-4 h-12 w-full rounded-full bg-leaf font-bold text-cream">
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
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50"
          onClick={() => setReportOpen(false)}
        >
          <form
            onSubmit={submitReport}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-cream p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl">{t(lang, "reportRecipe")}</h2>
              <button type="button" onClick={() => setReportOpen(false)} aria-label={t(lang, "close")}>
                <Icon name="x" />
              </button>
            </div>
            <div className="mt-3 space-y-2">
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
                  className={`flex items-center gap-3 rounded-xl border p-3 ${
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
            <button type="submit" className="mt-4 h-12 w-full rounded-full bg-chilli font-bold text-cream">
              {t(lang, "sendReport")}
            </button>
          </form>
        </div>
      )}
    </article>
  );
}

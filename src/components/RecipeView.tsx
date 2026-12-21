"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { getIngredient } from "@/data/ingredients";
import { href, t, tx, type StringKey } from "@/lib/i18n";
import { EMPTY_LIST, EMPTY_SHOPPING, KEYS, useLocalStore } from "@/lib/local-store";
import {
  DAILY_REF,
  dietOf,
  displayAmount,
  fmtNutrient,
  gramsText,
  isHighProtein,
  NUTRIENT_KEYS,
  perServing,
  totalsFor,
} from "@/lib/recipe-math";
import type { Lang, Nutrients, Recipe } from "@/lib/types";
import { DishArt } from "./DishArt";
import { Icon } from "./Icon";
import { AdSlot, ChefHats, DietDot } from "./RecipeBits";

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

export function RecipeView({ recipe, lang }: { recipe: Recipe; lang: Lang }) {
  const [servings, setServings] = useState(recipe.baseServings);
  const [showGrams, setShowGrams] = useState(false);
  const [wholeDish, setWholeDish] = useState(false);
  const [fullNutrition, setFullNutrition] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);
  const [added, setAdded] = useState(false);
  const [openSub, setOpenSub] = useState<string | null>(null);
  const [saved, setSaved] = useLocalStore(KEYS.saved, EMPTY_LIST);
  const [, setShopping] = useLocalStore(KEYS.shopping, EMPTY_SHOPPING);

  const factor = servings / recipe.baseServings;
  const diet = useMemo(() => dietOf(recipe), [recipe]);
  const per = useMemo(() => perServing(recipe), [recipe]);
  const shown = wholeDish ? totalsFor(recipe, servings) : per;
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
    const items = recipe.groups.flatMap((g, gi) =>
      g.items
        .map((item, ii) => ({ item, key: `${gi}-${ii}` }))
        .filter(({ key }) => missing.includes(key))
        .map(({ item }) => ({
          ing: item.ing,
          text: `${displayAmount(item, factor, lang).text} ${tx(lang, getIngredient(item.ing).name)}`,
          recipe: recipe.slug,
        })),
    );
    setShopping((prev) => [...prev.filter((p) => !items.some((i) => i.ing === p.ing)), ...items]);
    setAdded(true);
  }

  async function share() {
    const url = window.location.href;
    const text = `${tx(lang, recipe.title)}: ${tx(lang, recipe.description)}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: tx(lang, recipe.title), text, url });
      } catch {
        // Cancelled: nothing to do.
      }
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, "_blank", "noopener");
    }
  }

  return (
    <article>
      {/* 1. Header */}
      <DishArt recipe={recipe} className="block aspect-[20/11] w-full" />
      <div className="px-4 pt-4">
        <div className="flex items-start gap-2">
          <span className="mt-2.5">
            <DietDot type={diet.type} size={18} />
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
        <div className="mt-1 flex flex-wrap gap-x-4 text-[0.95rem] text-ink-soft">
          <span>
            {t(lang, "by")} {recipe.author}
          </span>
          <span>{recipe.ratingCount === 0 ? t(lang, "noRatings") : `★ ${recipe.rating.toFixed(1)} (${recipe.ratingCount})`}</span>
        </div>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => setSaved((s) => (s.includes(recipe.slug) ? s.filter((x) => x !== recipe.slug) : [...s, recipe.slug]))}
            aria-pressed={isSaved}
            className={`flex h-10 items-center gap-1.5 rounded-full border px-4 font-semibold ${
              isSaved ? "border-chilli bg-chilli-soft text-chilli" : "border-line bg-paper"
            }`}
          >
            <Icon name="heart" filled={isSaved} size={18} />
            {t(lang, isSaved ? "saved" : "save")}
          </button>
          <button
            type="button"
            onClick={share}
            className="flex h-10 items-center gap-1.5 rounded-full border border-line bg-paper px-4 font-semibold"
          >
            <Icon name="share" size={18} />
            {t(lang, "share")}
          </button>
        </div>
      </div>

      {/* 2. Servings */}
      <div className="sticky top-[53px] z-20 mt-5 border-y border-line bg-turmeric-soft px-4 py-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold">{t(lang, "cookingFor")}</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label={t(lang, "fewer")}
              disabled={servings <= 1}
              onClick={() => setServings((s) => Math.max(1, s - 1))}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-paper disabled:opacity-40"
            >
              <Icon name="minus" />
            </button>
            <span className="min-w-[5.5rem] text-center text-lg font-bold" aria-live="polite">
              {servings} {t(lang, servings === 1 ? "person" : "people")}
            </span>
            <button
              type="button"
              aria-label={t(lang, "more")}
              disabled={servings >= 20}
              onClick={() => setServings((s) => Math.min(20, s + 1))}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-paper disabled:opacity-40"
            >
              <Icon name="plus" />
            </button>
          </div>
        </div>
      </div>

      {/* 3. Nutrition at a glance */}
      <Section title={t(lang, "nutrition")}>
        <div className="rounded-[var(--radius-card)] border border-line bg-paper p-4">
          <div className="flex items-end justify-between">
            <div>
              <span className="text-4xl font-bold">{fmtNutrient("kcal", per.kcal)}</span>
              <span className="ml-1.5 text-ink-soft">
                {t(lang, "kcal")} {t(lang, "perPerson")}
              </span>
            </div>
          </div>
          <div className="mt-3 flex h-3 overflow-hidden rounded-full" aria-hidden="true">
            <span style={{ width: `${(macroKcal.protein / macroTotal) * 100}%` }} className="bg-leaf" />
            <span style={{ width: `${(macroKcal.carbs / macroTotal) * 100}%` }} className="bg-turmeric" />
            <span style={{ width: `${(macroKcal.fat / macroTotal) * 100}%` }} className="bg-chilli" />
          </div>
          <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
            {(["protein", "carbs", "fat"] as const).map((k, i) => (
              <div key={k}>
                <dt className="flex items-center gap-1.5 text-ink-soft">
                  <span className={`inline-block h-2.5 w-2.5 rounded-full ${["bg-leaf", "bg-turmeric", "bg-chilli"][i]}`} />
                  {t(lang, `n_${k}` as StringKey)}
                </dt>
                <dd className="text-lg font-bold">
                  {fmtNutrient(k, per[k])} g
                </dd>
              </div>
            ))}
          </dl>

          <button
            type="button"
            onClick={() => setFullNutrition((v) => !v)}
            aria-expanded={fullNutrition}
            className="mt-3 flex items-center gap-1 font-semibold text-chilli"
          >
            {t(lang, fullNutrition ? "hideFullNutrition" : "seeFullNutrition")}
            <Icon name="chevron-down" size={18} className={fullNutrition ? "rotate-180" : ""} />
          </button>

          {fullNutrition && (
            <div className="mt-3">
              <div role="tablist" className="inline-flex rounded-full border border-line p-0.5 text-sm font-semibold">
                {([false, true] as const).map((w) => (
                  <button
                    key={String(w)}
                    role="tab"
                    type="button"
                    aria-selected={wholeDish === w}
                    onClick={() => setWholeDish(w)}
                    className={`rounded-full px-3 py-1 ${wholeDish === w ? "bg-ink text-cream" : ""}`}
                  >
                    {w ? `${t(lang, "wholeDishTab")} (${servings})` : t(lang, "perPersonTab")}
                  </button>
                ))}
              </div>
              <table className="mt-3 w-full text-[0.95rem]">
                <tbody>
                  {NUTRIENT_KEYS.map((k) => {
                    const pct = Math.round((per[k] / DAILY_REF[k]) * 100);
                    return (
                      <tr key={k} className="border-b border-line last:border-0">
                        <th scope="row" className="py-1.5 text-left font-normal">
                          {t(lang, `n_${k}` as StringKey)}
                        </th>
                        <td className="py-1.5 text-right font-semibold">
                          {fmtNutrient(k, shown[k])} {k === "kcal" ? t(lang, "kcal") : UNITS[k]}
                        </td>
                        <td className="w-24 py-1.5 pl-3 text-right text-sm text-ink-soft">
                          {!wholeDish && `${pct}%`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!wholeDish && <p className="mt-1 text-right text-xs text-ink-soft">% {t(lang, "dailyNeeds")}</p>}
              <p className="mt-3 text-xs text-ink-soft">
                {t(lang, "nutritionNote")} {t(lang, "salt_note")}
              </p>
            </div>
          )}
        </div>
      </Section>

      {/* 4. Badges */}
      <div className="mt-4 flex flex-wrap gap-2 px-4 text-sm font-semibold">
        <span className="rounded-full bg-leaf-soft px-3 py-1">
          {t(lang, diet.type === "veg" ? "b_veg" : diet.type === "egg" ? "b_egg" : "b_nonveg")}
        </span>
        {diet.jain && <span className="rounded-full bg-leaf-soft px-3 py-1">{t(lang, "b_jain")}</span>}
        {!diet.jain && diet.noOnionGarlic && <span className="rounded-full bg-leaf-soft px-3 py-1">{t(lang, "b_noOG")}</span>}
        {diet.vegan && <span className="rounded-full bg-leaf-soft px-3 py-1">{t(lang, "b_vegan")}</span>}
        {isHighProtein(recipe) && <span className="rounded-full bg-turmeric-soft px-3 py-1">{t(lang, "b_protein")}</span>}
        {diet.allergens.length > 0 && (
          <span className="rounded-full bg-chilli-soft px-3 py-1 text-chilli">
            {t(lang, "contains")}: {diet.allergens.map((a) => t(lang, `a_${a}` as StringKey)).join(", ")}
          </span>
        )}
      </div>
      {usesHing && diet.allergens.includes("gluten") && (
        <p className="mt-2 px-4 text-sm text-ink-soft">{t(lang, "glutenHingNote")}</p>
      )}

      {/* 5. Ingredients */}
      <Section title={t(lang, "ingredients")}>
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-ink-soft">{t(lang, "tickMissing")}</p>
          <div className="inline-flex shrink-0 rounded-full border border-line p-0.5 text-sm font-semibold">
            {([false, true] as const).map((g) => (
              <button
                key={String(g)}
                type="button"
                aria-pressed={showGrams === g}
                onClick={() => setShowGrams(g)}
                className={`rounded-full px-3 py-1 ${showGrams === g ? "bg-ink text-cream" : ""}`}
              >
                {t(lang, g ? "grams" : "kitchenMeasures")}
              </button>
            ))}
          </div>
        </div>

        {recipe.groups.map((group, gi) => (
          <div key={gi} className="mt-4">
            {recipe.groups.length > 1 && <h3 className="font-bold text-ink-soft">{tx(lang, group.name)}</h3>}
            <ul className="mt-1 divide-y divide-line rounded-[var(--radius-card)] border border-line bg-paper">
              {group.items.map((item, ii) => {
                const key = `${gi}-${ii}`;
                const ing = getIngredient(item.ing);
                const amt = displayAmount(item, factor, lang);
                const isMissing = missing.includes(key);
                return (
                  <li key={key} className="px-3 py-2.5">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        aria-label={`${tx(lang, ing.name)}: ${t(lang, "missing")}`}
                        checked={isMissing}
                        onChange={() => toggleMissing(key)}
                        className="mt-1.5 h-5 w-5 shrink-0 accent-chilli"
                      />
                      <div className="flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="min-w-[5.5rem] font-bold">
                            {showGrams ? gramsText(amt.grams, lang) : amt.text}
                            {amt.approx && !showGrams && (
                              <span title={t(lang, "approxNote")} className="ml-0.5 text-turmeric">
                                *
                              </span>
                            )}
                          </span>
                          <span className={isMissing ? "line-through decoration-chilli" : ""}>{tx(lang, ing.name)}</span>
                        </div>
                        <div className="text-sm text-ink-soft">
                          {item.note && <span>{tx(lang, item.note)}</span>}
                          {item.toTaste && <span>{item.note ? " · " : ""}{t(lang, "toTaste")}</span>}
                          {item.optional && <span>{item.note || item.toTaste ? " · " : ""}{t(lang, "optional")}</span>}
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
        {!showGrams && recipe.groups.some((g) => g.items.some((i) => displayAmount(i, factor, lang).approx)) && (
          <p className="mt-2 text-xs text-ink-soft">
            <span className="text-turmeric">*</span> {t(lang, "approxNote")}
          </p>
        )}
        {missing.length > 0 && (
          <button
            type="button"
            onClick={addMissingToList}
            className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-leaf font-semibold text-cream"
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
        <p className="text-ink-soft">{t(lang, "communitySoon")}</p>
        <button
          type="button"
          disabled
          className="mt-3 h-10 rounded-full border border-line bg-paper px-4 font-semibold opacity-60"
          title={t(lang, "comingNext")}
        >
          {t(lang, "suggestEdit")} · {t(lang, "comingNext")}
        </button>
      </Section>

      {/* Start cooking, fixed above the bottom bar */}
      <div className="h-20" />
      <div className="fixed inset-x-0 bottom-16 z-20 mx-auto max-w-md px-4 pb-[env(safe-area-inset-bottom)]">
        <Link
          href={href(lang, `/recipe/${recipe.slug}/cook?servings=${servings}`)}
          className="flex h-14 items-center justify-center gap-2 rounded-full bg-chilli text-lg font-bold text-cream shadow-lg"
        >
          <Icon name="pot" size={22} />
          {t(lang, "startCooking")}
        </Link>
      </div>
    </article>
  );
}

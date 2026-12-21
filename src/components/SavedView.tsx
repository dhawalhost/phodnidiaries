"use client";

import { RECIPES } from "@/data/recipes";
import { t } from "@/lib/i18n";
import { EMPTY_LIST, EMPTY_SHOPPING, KEYS, useLocalStore } from "@/lib/local-store";
import type { Lang } from "@/lib/types";
import { RecipeCard } from "./RecipeBits";

export function SavedView({ lang }: { lang: Lang }) {
  const [saved] = useLocalStore(KEYS.saved, EMPTY_LIST);
  const [shopping, setShopping] = useLocalStore(KEYS.shopping, EMPTY_SHOPPING);
  const recipes = RECIPES.filter((r) => saved.includes(r.slug));

  return (
    <div className="px-4 pt-5">
      <h1 className="font-display text-3xl">{t(lang, "savedTitle")}</h1>
      <p className="text-sm text-ink-soft">{t(lang, "onThisPhone")}</p>
      {recipes.length === 0 ? (
        <p className="mt-4 rounded-[var(--radius-card)] border border-dashed border-line p-4 text-ink-soft">
          {t(lang, "savedEmpty")}
        </p>
      ) : (
        <div className="mt-4 grid gap-3">
          {recipes.map((r) => (
            <RecipeCard key={r.slug} recipe={r} lang={lang} wide />
          ))}
        </div>
      )}

      <h2 className="mt-8 text-xl font-bold">{t(lang, "shoppingList")}</h2>
      {shopping.length === 0 ? (
        <p className="mt-2 text-ink-soft">{t(lang, "shoppingEmpty")}</p>
      ) : (
        <>
          <ul className="mt-2 divide-y divide-line rounded-[var(--radius-card)] border border-line bg-paper">
            {shopping.map((item) => (
              <li key={item.ing} className="px-3 py-2.5">
                <label className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-leaf"
                    onChange={() => setShopping((s) => s.filter((x) => x.ing !== item.ing))}
                  />
                  <span>{item.text}</span>
                </label>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setShopping([])}
            className="mt-3 h-10 rounded-full border border-line bg-paper px-4 font-semibold"
          >
            {t(lang, "clearList")}
          </button>
        </>
      )}
    </div>
  );
}

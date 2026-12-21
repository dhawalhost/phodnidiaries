import { useMemo, useState } from "react";
import { RecipeCard } from "../components/RecipeBits";
import { useApp } from "../lib/AppContext";
import { t, type StringKey } from "../lib/i18n";
import { EMPTY_LIST, EMPTY_SHOPPING, KEYS, useLocalStore, type ShoppingItem } from "../lib/local-store";
import type { Lang } from "../lib/types";

const GROUP_ORDER = ["veg", "dairy", "pulse", "grain", "protein", "spice", "fat", "nut", "other"];

export function SavedPage({ lang }: { lang: Lang }) {
  const { recipes } = useApp();
  const [saved] = useLocalStore(KEYS.saved, EMPTY_LIST);
  const [shopping, setShopping] = useLocalStore(KEYS.shopping, EMPTY_SHOPPING);
  const [showAffiliateNote, setShowAffiliateNote] = useState(false);

  const savedRecipes = recipes.filter((r) => saved.includes(r.slug));

  const grouped = useMemo(() => {
    const map = new Map<string, ShoppingItem[]>();
    for (const item of shopping) {
      const g = item.group || "other";
      const arr = map.get(g) ?? [];
      arr.push(item);
      map.set(g, arr);
    }
    return [...map.entries()].sort((a, b) => GROUP_ORDER.indexOf(a[0]) - GROUP_ORDER.indexOf(b[0]));
  }, [shopping]);

  return (
    <div className="px-4 pt-5">
      <h1 className="font-display text-3xl">{t(lang, "savedTitle")}</h1>
      <p className="text-sm text-ink-soft">{t(lang, "onThisPhone")}</p>
      {savedRecipes.length === 0 ? (
        <p className="mt-4 rounded-[var(--radius-card)] border border-dashed border-line p-4 text-ink-soft">
          {t(lang, "savedEmpty")}
        </p>
      ) : (
        <div className="mt-4 grid gap-3">
          {savedRecipes.map((r) => (
            <RecipeCard key={r.slug} recipe={r} lang={lang} wide />
          ))}
        </div>
      )}

      <h2 className="mt-8 text-xl font-bold">{t(lang, "shoppingList")}</h2>
      {shopping.length === 0 ? (
        <p className="mt-2 text-ink-soft">{t(lang, "shoppingEmpty")}</p>
      ) : (
        <>
          <div className="mt-3 space-y-4">
            {grouped.map(([group, items]) => (
              <div key={group}>
                <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-ink-soft">
                  {t(lang, `group_${group}` as StringKey)}
                </h3>
                <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-line bg-paper">
                  {items.map((item) => (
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
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowAffiliateNote((v) => !v)}
              className="h-11 flex-1 rounded-full bg-leaf px-4 font-bold text-cream"
            >
              {t(lang, "orderMissing")}
            </button>
            <button
              type="button"
              onClick={() => setShopping([])}
              className="h-11 rounded-full border border-line bg-paper px-4 font-semibold"
            >
              {t(lang, "clearList")}
            </button>
          </div>
          {showAffiliateNote && (
            <p className="mt-2 rounded-xl bg-turmeric-soft px-3 py-2 text-xs text-ink">
              {t(lang, "orderAffiliateNote")}
            </p>
          )}
        </>
      )}
    </div>
  );
}

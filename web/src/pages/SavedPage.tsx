import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { RecipeCard } from "../components/RecipeBits";
import { useApp } from "../lib/AppContext";
import { href, t, type StringKey } from "../lib/i18n";
import { EMPTY_LIST, EMPTY_SHOPPING, KEYS, useLocalStore, type ShoppingItem } from "../lib/local-store";
import type { Lang } from "../lib/types";

const GROUP_ORDER = ["veg", "dairy", "pulse", "grain", "protein", "spice", "fat", "nut", "other"];

export function SavedPage({ lang }: { lang: Lang }) {
  const { recipes, ads } = useApp();
  const [saved] = useLocalStore(KEYS.saved, EMPTY_LIST);
  const [shopping, setShopping] = useLocalStore(KEYS.shopping, EMPTY_SHOPPING);
  const [showAffiliateNote, setShowAffiliateNote] = useState(false);

  const amazonUrl = useMemo(() => {
    const tag = ads.amazonAffiliateTag?.trim();
    if (!tag || shopping.length === 0) return "";
    const query = shopping.slice(0, 4).map((i) => i.text).join(" ");
    return `https://www.amazon.in/s?k=${encodeURIComponent(query)}&tag=${encodeURIComponent(tag)}`;
  }, [ads.amazonAffiliateTag, shopping]);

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
    <div className="pt-6 pb-12">
      <header className="reveal border-b border-line pb-6">
        <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-chilli">
          Personal Archive
        </p>
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-4">
          <h1 className="font-display text-4xl leading-[1.06] tracking-tight text-ink sm:text-5xl">
            {t(lang, "savedTitle")}
          </h1>
          <p className="text-sm text-ink-soft">{t(lang, "onThisPhone")}</p>
        </div>
      </header>

      <div className="mt-8 lg:grid lg:grid-cols-12 lg:gap-12">
        <section className="reveal reveal-delay-1 min-w-0 lg:col-span-7">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="text-[0.75rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
              Bookmarked Dishes
            </h2>
            <span className="font-mono-num text-xs text-ink-soft">{savedRecipes.length}</span>
          </div>

          {savedRecipes.length === 0 ? (
            <div className="rounded-[var(--radius-panel)] border border-dashed border-line-strong bg-paper/70 p-8 text-center sm:p-12">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-line bg-cream text-ink-soft">
                <Icon name="heart" size={20} />
              </div>
              <p className="mx-auto mt-4 max-w-sm text-[0.98rem] leading-relaxed text-ink-soft">
                {t(lang, "savedEmpty")}
              </p>
              <Link
                to={href(lang, "/search")}
                className="press-tactile mt-5 inline-flex h-11 items-center gap-2 rounded-full border border-ink bg-paper px-5 text-sm font-semibold text-ink hover:bg-ink hover:text-paper"
              >
                {t(lang, "navSearch")}
                <Icon name="chevron-right" size={15} />
              </Link>
            </div>
          ) : (
            <div className="grid gap-4">
              {savedRecipes.map((r) => (
                <RecipeCard key={r.slug} recipe={r} lang={lang} variant="ledger" />
              ))}
            </div>
          )}
        </section>

        <aside className="reveal reveal-delay-2 mt-10 min-w-0 lg:col-span-5 lg:mt-0">
          <div className="rounded-[var(--radius-panel)] border border-line bg-paper p-5 sm:p-6 lg:sticky lg:top-20">
            <div className="flex items-baseline justify-between border-b border-line pb-3.5">
              <h2 className="font-display text-2xl text-ink">{t(lang, "shoppingList")}</h2>
              <span className="font-mono-num text-xs text-ink-soft">{shopping.length} items</span>
            </div>

            {shopping.length === 0 ? (
              <div className="py-10 text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-line bg-cream text-ink-soft">
                  <Icon name="cart" size={18} />
                </div>
                <p className="mx-auto mt-3 max-w-xs text-sm leading-relaxed text-ink-soft">
                  {t(lang, "shoppingEmpty")}
                </p>
              </div>
            ) : (
              <>
                <div className="mt-5 space-y-5">
                  {grouped.map(([group, items]) => (
                    <div key={group}>
                      <h3 className="mb-2 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
                        {t(lang, `group_${group}` as StringKey)}
                      </h3>
                      <ul className="divide-y divide-line border-t border-b border-line">
                        {items.map((item) => (
                          <li key={item.ing} className="py-2.5">
                            <label className="flex cursor-pointer items-center gap-3 text-[0.95rem] text-ink hover:text-chilli">
                              <input
                                type="checkbox"
                                className="h-4.5 w-4.5 shrink-0 accent-leaf"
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

                <div className="mt-6 flex flex-wrap gap-2.5">
                  {amazonUrl ? (
                    <a
                      href={amazonUrl}
                      target="_blank"
                      rel="sponsored noopener noreferrer"
                      className="press-tactile inline-flex h-11 flex-1 items-center justify-center rounded-full bg-leaf px-5 text-sm font-semibold text-paper hover:opacity-95"
                    >
                      {t(lang, "orderMissing")}
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowAffiliateNote((v) => !v)}
                      className="press-tactile h-11 flex-1 rounded-full bg-leaf px-5 text-sm font-semibold text-paper hover:opacity-95"
                    >
                      {t(lang, "orderMissing")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShopping([])}
                    className="press-tactile h-11 rounded-full border border-line bg-cream px-4 text-sm font-semibold text-ink hover:border-ink"
                  >
                    {t(lang, "clearList")}
                  </button>
                </div>
                {amazonUrl && (
                  <p className="mt-2.5 text-[0.72rem] leading-relaxed text-ink-soft">
                    {t(lang, "affiliateDisclosure")}
                  </p>
                )}
                {showAffiliateNote && !amazonUrl && (
                  <p className="mt-3 rounded-xl border border-turmeric/40 bg-turmeric-soft px-3.5 py-2.5 text-xs leading-relaxed text-ink">
                    {t(lang, "orderAffiliateNote")}
                  </p>
                )}
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

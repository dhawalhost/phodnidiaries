"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { getIngredient } from "@/data/ingredients";
import { RECIPES } from "@/data/recipes";
import { applyFilters, FILTERS } from "@/lib/filters";
import { t, tx } from "@/lib/i18n";
import { kitchenMatches, mainIngredients, searchRecipes } from "@/lib/search";
import type { Lang } from "@/lib/types";
import { Icon } from "./Icon";
import { RecipeCard } from "./RecipeBits";

const KITCHEN_CHOICES = [...new Set(RECIPES.flatMap(mainIngredients))].sort((a, b) =>
  getIngredient(a).group.localeCompare(getIngredient(b).group),
);

export function SearchView({ lang }: { lang: Lang }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const kitchen = params.get("mode") === "kitchen";
  const [q, setQ] = useState(params.get("q") ?? "");
  const filters = (params.get("f") ?? "").split(",").filter(Boolean);
  const [have, setHave] = useState<string[]>([]);

  function setParam(name: string, value: string | null) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(name, value);
    else next.delete(name);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  }

  function toggleFilter(id: string) {
    const next = filters.includes(id) ? filters.filter((f) => f !== id) : [...filters, id];
    setParam("f", next.join(",") || null);
  }

  const results = applyFilters(searchRecipes(RECIPES, q), filters);
  const matches = kitchenMatches(applyFilters(RECIPES, filters), have);

  return (
    <div className="px-4 pt-4">
      <div className="flex rounded-full border border-line bg-paper p-1 text-[0.95rem] font-semibold">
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
        <label className="mt-4 flex h-12 items-center gap-2 rounded-full border border-line bg-paper px-4 focus-within:border-ink">
          <Icon name="search" className="text-ink-soft" />
          <input
            autoFocus
            type="text"
            inputMode="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
            }}
            onBlur={() => setParam("q", q || null)}
            placeholder={t(lang, "searchPlaceholder")}
            className="h-full flex-1 bg-transparent outline-none"
            enterKeyHint="search"
          />
          {q && (
            <button type="button" aria-label={t(lang, "close")} onClick={() => setQ("")}>
              <Icon name="x" className="text-ink-soft" />
            </button>
          )}
        </label>
      )}

      <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
        {FILTERS.map((f) => {
          const on = filters.includes(f.id);
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={on}
              onClick={() => toggleFilter(f.id)}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-[0.95rem] font-semibold ${
                on ? "border-ink bg-ink text-cream" : "border-line bg-paper"
              }`}
            >
              {t(lang, f.key)}
            </button>
          );
        })}
      </div>

      {kitchen ? (
        <>
          <p className="mt-4 text-ink-soft">{t(lang, "kitchenHint")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {KITCHEN_CHOICES.map((id) => {
              const on = have.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setHave((h) => (on ? h.filter((x) => x !== id) : [...h, id]))}
                  className={`flex items-center gap-1 rounded-full border px-3 py-1.5 text-[0.95rem] ${
                    on ? "border-leaf bg-leaf-soft font-semibold" : "border-line bg-paper"
                  }`}
                >
                  {on && <Icon name="check" size={16} className="text-leaf" />}
                  {tx(lang, getIngredient(id).name).split(" (")[0]}
                </button>
              );
            })}
          </div>
          <div className="mt-5 grid gap-3">
            {matches.map(({ recipe, missing }) => (
              <div key={recipe.slug}>
                <p className={`mb-1 text-sm font-semibold ${missing.length === 0 ? "text-leaf" : "text-ink-soft"}`}>
                  {missing.length === 0
                    ? `✓ ${t(lang, "canMakeNow")}`
                    : `${t(lang, "missing")}: ${missing.map((id) => tx(lang, getIngredient(id).name).split(" (")[0]).join(", ")}`}
                </p>
                <RecipeCard recipe={recipe} lang={lang} wide />
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <p className="mt-4 text-sm text-ink-soft" aria-live="polite">
            {results.length} {t(lang, results.length === 1 ? "result" : "results")}
          </p>
          {results.length === 0 ? (
            <p className="mt-6 text-center text-ink-soft">{t(lang, "noResults")}</p>
          ) : (
            <div className="mt-2 grid gap-3">
              {results.map((r) => (
                <RecipeCard key={r.slug} recipe={r} lang={lang} wide />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { AdSlot, RecipeCard, SponsoredBanner } from "../components/RecipeBits";
import { useApp } from "../lib/AppContext";
import { FILTERS } from "../lib/filters";
import { href, t, type StringKey } from "../lib/i18n";
import { totalMin } from "../lib/recipe-math";
import type { EnrichedRecipe, Lang } from "../lib/types";

function Row({ lang, title, recipes }: { lang: Lang; title: StringKey; recipes: EnrichedRecipe[] }) {
  if (recipes.length === 0) return null;
  return (
    <section className="mt-7">
      <h2 className="px-4 text-xl font-bold">{t(lang, title)}</h2>
      <div className="no-scrollbar mt-3 flex snap-x gap-3 overflow-x-auto px-4 pb-1">
        {recipes.map((r) => (
          <div key={r.slug} className="snap-start">
            <RecipeCard recipe={r} lang={lang} />
          </div>
        ))}
      </div>
    </section>
  );
}

export function HomePage({ lang }: { lang: Lang }) {
  const { recipes, loading, error } = useApp();

  if (loading && recipes.length === 0) {
    return (
      <div className="px-4 pt-6 text-ink-soft">
        <p>{t(lang, "tagline")}…</p>
      </div>
    );
  }
  if (error && recipes.length === 0) {
    return (
      <div className="px-4 pt-6">
        <p className="rounded-xl bg-chilli-soft p-4 text-chilli">{error}</p>
      </div>
    );
  }

  const quickBreakfasts = recipes.filter((r) => r.meal.includes("breakfast") || totalMin(r) <= 25);
  const regional = recipes.filter((r) => !r.region.en.toLowerCase().includes("home kitchen"));
  const trending = [...recipes].sort((a, b) => b.rating * Math.max(1, b.ratingCount) - a.rating * Math.max(1, a.ratingCount));
  const community = [...recipes].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  const sponsored = recipes.find((r) => Boolean(r.sponsoredBy));

  return (
    <div>
      <section className="px-4 pt-5">
        <p className="font-display text-[1.7rem] leading-tight text-ink">{t(lang, "tagline")}</p>
        <Link
          to={href(lang, "/search")}
          className="mt-4 flex h-12 items-center gap-2 rounded-full border border-line bg-paper px-4 text-ink-soft"
        >
          <Icon name="search" size={20} />
          {t(lang, "searchPlaceholder")}
        </Link>
        <Link
          to={href(lang, "/search?mode=kitchen")}
          className="mt-3 flex items-center justify-between rounded-[var(--radius-card)] bg-leaf px-4 py-3 text-cream"
        >
          <span>
            <span className="block text-lg font-bold">{t(lang, "whatsInKitchen")}</span>
            <span className="block text-sm opacity-90">{t(lang, "whatsInKitchenSub")}</span>
          </span>
          <Icon name="chevron-right" size={24} />
        </Link>
      </section>

      <nav aria-label="Filters" className="no-scrollbar mt-4 flex gap-2 overflow-x-auto px-4">
        {FILTERS.map((f) => (
          <Link
            key={f.id}
            to={href(lang, `/search?f=${f.id}`)}
            className="shrink-0 rounded-full border border-line bg-paper px-3.5 py-1.5 text-[0.95rem] font-semibold"
          >
            {t(lang, f.key)}
          </Link>
        ))}
      </nav>

      <Row lang={lang} title="rowQuick" recipes={quickBreakfasts} />
      <Row lang={lang} title="rowRegional" recipes={regional} />

      <div className="mt-7 px-4">
        <AdSlot lang={lang} />
      </div>

      <Row lang={lang} title="rowTrending" recipes={trending} />
      <Row lang={lang} title="rowCommunity" recipes={community} />

      {sponsored && (
        <div className="mt-7 px-4">
          <SponsoredBanner recipe={sponsored} lang={lang} />
        </div>
      )}

      <section className="mt-7 px-4">
        <h2 className="text-xl font-bold">{t(lang, "rowAll")}</h2>
        <div className="mt-3 grid gap-3">
          {recipes.map((r) => (
            <RecipeCard key={r.slug} recipe={r} lang={lang} wide />
          ))}
        </div>
      </section>
    </div>
  );
}

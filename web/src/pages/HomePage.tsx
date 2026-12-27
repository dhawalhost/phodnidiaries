import { Fragment, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DishArt } from "../components/DishArt";
import { Icon } from "../components/Icon";
import {
  AdSlot,
  DietDot,
  MacroBar,
  RecipeCard,
  SkeletonCard,
  SponsoredBanner,
} from "../components/RecipeBits";
import { useApp } from "../lib/AppContext";
import { FILTERS } from "../lib/filters";
import { href, t, tx } from "../lib/i18n";
import { fmtNutrient, totalMin } from "../lib/recipe-math";
import { mainIngredients } from "../lib/search";
import type { Lang } from "../lib/types";

export function HomePage({ lang }: { lang: Lang }) {
  const { recipes, ingMap, loading, error, ads } = useApp();
  const feedEvery = Math.min(20, Math.max(4, ads.maxFeedFrequency ?? 8));
  const navigate = useNavigate();
  const [heroQuery, setHeroQuery] = useState("");
  const [pantryPick, setPantryPick] = useState<string[]>([]);

  const pantryOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of recipes) {
      for (const id of mainIngredients(r, ingMap)) {
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([id]) => id)
      .filter((id) => Boolean(ingMap[id]));
  }, [recipes, ingMap]);

  if (loading && recipes.length === 0) {
    return (
      <div className="pt-8 lg:pt-12">
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="skeleton-shimmer h-4 w-48 rounded-full" />
            <div className="skeleton-shimmer h-16 w-4/5 rounded-2xl" />
            <div className="skeleton-shimmer h-12 w-full max-w-md rounded-full" />
          </div>
          <div className="lg:col-span-5">
            <SkeletonCard />
          </div>
        </div>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </div>
    );
  }

  if (error && recipes.length === 0) {
    return (
      <div className="pt-10">
        <p className="rounded-2xl border border-chilli/30 bg-chilli-soft p-5 text-chilli">{error}</p>
      </div>
    );
  }

  const featured = recipes.find((r) => r.slug === "dal-tadka") ?? recipes[0];
  const inlineThumb = recipes.find((r) => r.slug === "kanda-poha") ?? recipes[1];
  const quickList = recipes.filter((r) => r.slug !== featured?.slug).slice(0, 4);
  const spreadLead = quickList[0];
  const spreadStack = quickList.slice(1, 4);
  const galleryRow = recipes.filter((r) => r.meal.includes("breakfast") || totalMin(r) <= 30);
  const sponsored = recipes.find((r) => Boolean(r.sponsoredBy));

  function handleHeroSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = heroQuery.trim();
    navigate(href(lang, q ? `/search?q=${encodeURIComponent(q)}` : "/search"));
  }

  function togglePantry(id: string) {
    setPantryPick((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function launchPantry() {
    const query = pantryPick.length > 0 ? `?mode=kitchen&have=${encodeURIComponent(pantryPick.join(","))}` : "?mode=kitchen";
    navigate(href(lang, `/search${query}`));
  }

  return (
    <div className="pt-4 sm:pt-8 lg:pt-12">
      {/* 1. Asymmetric Editorial Hero (7 / 5 split on desktop) */}
      <section className="grid items-start gap-6 sm:gap-8 lg:grid-cols-12 lg:gap-12">
        <div className="reveal min-w-0 lg:col-span-7 lg:pt-4">
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-chilli">
            {lang === "en"
              ? "Indian Home Cooking · English & हिंदी"
              : "भारतीय घरेलू रसोई · हिंदी और अंग्रेज़ी"}
          </p>

          <h1 className="mt-3 font-display text-[clamp(2.15rem,7vw,4.6rem)] leading-[1.03] tracking-tight text-ink sm:mt-4">
            {lang === "en" ? (
              <>
                Cook every dish{" "}
                {inlineThumb && (
                  <span
                    className="mx-1 hidden h-[0.78em] w-[1.22em] -translate-y-[0.06em] overflow-hidden rounded-full border border-line-strong align-middle md:inline-block"
                    aria-hidden="true"
                  >
                    <DishArt recipe={inlineThumb} className="h-full w-full" priority />
                  </span>
                )}{" "}
                right the{" "}
                <span className="italic text-chilli">first</span> time.
              </>
            ) : (
              <>
                हर भारतीय{" "}
                {inlineThumb && (
                  <span
                    className="mx-1 hidden h-[0.78em] w-[1.22em] -translate-y-[0.06em] overflow-hidden rounded-full border border-line-strong align-middle md:inline-block"
                    aria-hidden="true"
                  >
                    <DishArt recipe={inlineThumb} className="h-full w-full" priority />
                  </span>
                )}{" "}
                व्यंजन, पहली बार में{" "}
                <span className="text-chilli">बिल्कुल सही</span>।
              </>
            )}
          </h1>

          <p className="mt-3 max-w-[54ch] text-[0.98rem] leading-relaxed text-ink-soft sm:mt-5 sm:text-[1.08rem]">
            {lang === "en"
              ? "Every recipe calculates nutrition from IFCT 2017 and USDA data, rescales cleanly to any number of people, and guides you one calm step at a time."
              : "हर रेसिपी IFCT 2017 और USDA डेटा से सटीक पोषण निकालती है, लोगों की संख्या के हिसाब से मात्रा बदलती है, और हर स्टेप आसान भाषा में सिखाती है।"}
          </p>

          {/* Hero Live Search Bar */}
          <form onSubmit={handleHeroSearch} className="mt-5 flex max-w-xl flex-col gap-3 sm:mt-7 sm:flex-row">
            <label className="flex h-12 flex-1 items-center gap-2.5 rounded-full border border-line-strong bg-paper pl-4 pr-1.5 transition-colors focus-within:border-chilli focus-within:ring-2 focus-within:ring-chilli/15 sm:h-13 sm:gap-3 sm:px-5">
              <Icon name="search" size={19} className="shrink-0 text-ink-soft" />
              <input
                type="text"
                value={heroQuery}
                onChange={(e) => setHeroQuery(e.target.value)}
                placeholder={t(lang, "searchPlaceholder")}
                className="h-full min-w-0 flex-1 bg-transparent text-[0.98rem] text-ink outline-none placeholder:text-ink-soft/80 sm:text-[1rem]"
              />
              <button
                type="submit"
                aria-label={t(lang, "searchTitle")}
                className="press-tactile flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink text-cream hover:bg-chilli sm:hidden"
              >
                <Icon name="chevron-right" size={18} />
              </button>
            </label>
            <button
              type="submit"
              className="press-tactile hidden h-13 shrink-0 rounded-full bg-ink px-7 text-[0.95rem] font-semibold text-cream hover:bg-chilli sm:inline-flex sm:items-center sm:justify-center"
            >
              {t(lang, "searchTitle")}
            </button>
          </form>

          {/* Hairline Filter Chips */}
          <div className="no-scrollbar -mx-4 mt-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:mt-6 sm:flex-wrap sm:overflow-visible sm:px-0">
            {FILTERS.map((f) => (
              <Link
                key={f.id}
                to={href(lang, `/search?f=${f.id}`)}
                className="press-tactile shrink-0 rounded-full border border-line bg-paper px-3.5 py-1.5 text-[0.84rem] font-semibold text-ink hover:border-ink hover:bg-cream-deep"
              >
                {t(lang, f.key)}
              </Link>
            ))}
          </div>
        </div>

        {/* Right Hero Monograph Plate — Clean photo + separated caption (ZERO overlapping text) */}
        {featured && (
          <article className="reveal reveal-delay-1 editorial-card min-w-0 overflow-hidden rounded-[1.5rem] border border-line bg-paper lg:col-span-5">
            <Link to={href(lang, `/recipe/${featured.slug}`)} className="block overflow-hidden">
              <div className="aspect-[4/3] w-full overflow-hidden bg-cream-deep">
                <DishArt recipe={featured} className="h-full w-full" priority />
              </div>
            </Link>
            <div className="p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2 text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                <span className="inline-flex items-center gap-2">
                  <DietDot type={featured.diet.type} size={13} />
                  {tx(lang, featured.region)}
                </span>
                <span className="font-mono-num text-ink">
                  {totalMin(featured)}m · {featured.baseServings} {t(lang, "people")}
                </span>
              </div>
              <Link to={href(lang, `/recipe/${featured.slug}`)}>
                <h2 className="mt-2 font-display text-[2rem] leading-tight text-ink hover:text-chilli">
                  {tx(lang, featured.title)}
                </h2>
              </Link>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
                {tx(lang, featured.description)}
              </p>

              {/* Nutrition Bar Strip */}
              <div className="mt-4 border-t border-line pt-4">
                <div className="flex items-baseline justify-between text-xs text-ink-soft">
                  <span className="font-mono-num text-base font-semibold text-ink">
                    {fmtNutrient("kcal", featured.nutrition.perServing.kcal)}{" "}
                    <span className="font-sans text-xs font-normal text-ink-soft">
                      {t(lang, "kcal")} / {t(lang, "perPerson")}
                    </span>
                  </span>
                  <span className="font-mono-num">
                    P {fmtNutrient("protein", featured.nutrition.perServing.protein)}g · C{" "}
                    {fmtNutrient("carbs", featured.nutrition.perServing.carbs)}g · F{" "}
                    {fmtNutrient("fat", featured.nutrition.perServing.fat)}g
                  </span>
                </div>
                <MacroBar
                  protein={featured.nutrition.perServing.protein}
                  carbs={featured.nutrition.perServing.carbs}
                  fat={featured.nutrition.perServing.fat}
                  className="mt-2 h-1.5"
                />
              </div>

              <div className="mt-5 flex gap-2.5">
                <Link
                  to={href(lang, `/recipe/${featured.slug}`)}
                  className="press-tactile flex h-11 flex-1 items-center justify-center rounded-full border border-line-strong bg-cream text-sm font-semibold text-ink hover:border-ink"
                >
                  {lang === "en" ? "Read recipe" : "रेसिपी देखें"}
                </Link>
                <Link
                  to={href(lang, `/recipe/${featured.slug}/cook`)}
                  className="press-tactile flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-chilli text-sm font-semibold text-paper hover:bg-[#9c3120]"
                >
                  <Icon name="pot" size={16} />
                  {t(lang, "startCooking")}
                </Link>
              </div>
            </div>
          </article>
        )}
      </section>

      {/* 2. Asymmetric Feature Spread ("Start Here") — 7 / 5 zig-zag */}
      {spreadLead && (
        <section className="reveal reveal-delay-2 mt-16 border-t border-line pt-10 lg:mt-24 lg:pt-12">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
                {lang === "en" ? "Curated for first-time cooks" : "शुरुआती रसोइयों के लिए"}
              </p>
              <h2 className="mt-1 font-display text-[clamp(1.85rem,3vw,2.6rem)] leading-tight text-ink">
                {t(lang, "rowBeginner")}
              </h2>
            </div>
            <Link
              to={href(lang, "/search?f=beginner")}
              className="inline-flex items-center gap-1 text-sm font-semibold text-chilli hover:underline"
            >
              {lang === "en" ? "View all" : "सभी देखें"}
              <Icon name="chevron-right" size={16} />
            </Link>
          </div>

          <div className="mt-7 grid gap-6 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-5">
              <RecipeCard recipe={spreadLead} lang={lang} wide showDescription className="h-full" />
            </div>
            <div className="grid min-w-0 gap-5 lg:col-span-7">
              {spreadStack.map((r) => (
                <RecipeCard key={r.slug} recipe={r} lang={lang} variant="ledger" wide />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 3. Interactive Pantry Studio Band */}
      <section className="reveal reveal-delay-3 mt-16 overflow-hidden rounded-[1.75rem] border border-line bg-paper p-6 sm:p-8 lg:mt-24 lg:grid lg:grid-cols-12 lg:items-center lg:gap-10 lg:p-12">
        <div className="min-w-0 lg:col-span-5">
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-leaf">
            {lang === "en" ? "Pantry Match" : "रसोई मिलान"}
          </p>
          <h2 className="mt-2 font-display text-[clamp(1.9rem,3vw,2.75rem)] leading-tight text-ink">
            {t(lang, "whatsInKitchen")}
          </h2>
          <p className="mt-3 max-w-[44ch] text-ink-soft">
            {t(lang, "kitchenHint")}
          </p>
          <button
            type="button"
            onClick={launchPantry}
            className="press-tactile mt-6 inline-flex h-12 items-center gap-2 rounded-full bg-leaf px-6 text-sm font-semibold text-paper hover:bg-[#26592e]"
          >
            <span>
              {pantryPick.length > 0
                ? `${lang === "en" ? "Find dishes with" : "व्यंजन खोजें"} ${pantryPick.length}`
                : lang === "en"
                  ? "Open pantry matcher"
                  : "पैंट्री खोज खोलें"}
            </span>
            <Icon name="chevron-right" size={18} />
          </button>
        </div>

        <div className="mt-6 flex min-w-0 flex-wrap gap-2 lg:col-span-7 lg:mt-0">
          {pantryOptions.map((id) => {
            const on = pantryPick.includes(id);
            return (
              <button
                key={id}
                type="button"
                aria-pressed={on}
                onClick={() => togglePantry(id)}
                className={`press-tactile inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-medium ${
                  on
                    ? "border-leaf bg-leaf-soft font-semibold text-leaf"
                    : "border-line bg-cream text-ink hover:border-line-strong"
                }`}
              >
                {on && <Icon name="check" size={15} className="text-leaf" />}
                {tx(lang, ingMap[id].name).split(" (")[0]}
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Horizontal Editorial Filmstrip */}
      {galleryRow.length > 0 && (
        <section className="mt-16 border-t border-line pt-10 lg:mt-24 lg:pt-12">
          <h2 className="font-display text-[clamp(1.75rem,2.6vw,2.3rem)] text-ink">
            {t(lang, "rowQuick")}
          </h2>
          <div className="no-scrollbar -mx-4 mt-6 flex snap-x items-stretch gap-5 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            {galleryRow.map((r) => (
              <div key={r.slug} className="flex shrink-0 snap-start">
                <RecipeCard recipe={r} lang={lang} className="h-full" />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5. Calm Magazine Ad + Sponsored Unit */}
      <div className="mt-16 grid items-stretch gap-6 lg:mt-20 lg:grid-cols-12">
        <div className={sponsored ? "min-w-0 lg:col-span-5" : "min-w-0 lg:col-span-12"}>
          <AdSlot lang={lang} placement="feed" className="h-full" />
        </div>
        {sponsored && (
          <div className="min-w-0 lg:col-span-7">
            <SponsoredBanner recipe={sponsored} lang={lang} className="h-full" />
          </div>
        )}
      </div>

      {/* 6. Complete Index (2-column ledger on desktop) */}
      <section className="mt-16 border-t border-line pt-10 lg:mt-24 lg:pt-12">
        <div className="flex items-end justify-between gap-4">
          <h2 className="font-display text-[clamp(1.75rem,2.6vw,2.3rem)] text-ink">
            {t(lang, "rowAll")}
          </h2>
          <span className="font-mono-num text-xs text-ink-soft">
            {recipes.length} {t(lang, recipes.length === 1 ? "result" : "results")}
          </span>
        </div>
        <div className="mt-7 grid gap-5 lg:grid-cols-2">
          {recipes.map((r, i) => (
            <Fragment key={r.slug}>
              <RecipeCard recipe={r} lang={lang} variant="ledger" wide />
              {/* At most one ad per N cards (Admin → Ads). AdSlot renders nothing when ads are off. */}
              {(i + 1) % feedEvery === 0 && i + 1 < recipes.length && (
                <div className="lg:col-span-2">
                  <AdSlot lang={lang} placement="feed" />
                </div>
              )}
            </Fragment>
          ))}
        </div>
      </section>
    </div>
  );
}

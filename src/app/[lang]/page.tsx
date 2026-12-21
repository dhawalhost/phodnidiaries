import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { AdSlot, RecipeCard } from "@/components/RecipeBits";
import { RECIPES } from "@/data/recipes";
import { FILTERS } from "@/lib/filters";
import { href, isLang, t, type StringKey } from "@/lib/i18n";
import { isHighProtein, totalMin } from "@/lib/recipe-math";
import type { Lang, Recipe } from "@/lib/types";

function Row({ lang, title, recipes }: { lang: Lang; title: StringKey; recipes: Recipe[] }) {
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

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();

  return (
    <div>
      <section className="px-4 pt-5">
        <p className="font-display text-[1.7rem] leading-tight text-ink">{t(lang, "tagline")}</p>
        <Link
          href={href(lang, "/search")}
          className="mt-4 flex h-12 items-center gap-2 rounded-full border border-line bg-paper px-4 text-ink-soft"
        >
          <Icon name="search" size={20} />
          {t(lang, "searchPlaceholder")}
        </Link>
        <Link
          href={href(lang, "/search?mode=kitchen")}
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
            href={href(lang, `/search?f=${f.id}`)}
            className="shrink-0 rounded-full border border-line bg-paper px-3.5 py-1.5 text-[0.95rem] font-semibold"
          >
            {t(lang, f.key)}
          </Link>
        ))}
      </nav>

      <Row lang={lang} title="rowBeginner" recipes={RECIPES.filter((r) => r.difficulty === 1)} />
      <Row lang={lang} title="rowQuick" recipes={RECIPES.filter((r) => totalMin(r) <= 20)} />

      <div className="mt-7 px-4">
        <AdSlot lang={lang} />
      </div>

      <Row lang={lang} title="rowBreakfast" recipes={RECIPES.filter((r) => r.meal.includes("breakfast"))} />
      <Row lang={lang} title="rowProtein" recipes={RECIPES.filter(isHighProtein)} />

      <section className="mt-7 px-4">
        <h2 className="text-xl font-bold">{t(lang, "rowAll")}</h2>
        <div className="mt-3 grid gap-3">
          {RECIPES.map((r) => (
            <RecipeCard key={r.slug} recipe={r} lang={lang} wide />
          ))}
        </div>
      </section>
    </div>
  );
}

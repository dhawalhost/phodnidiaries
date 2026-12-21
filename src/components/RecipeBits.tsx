import Link from "next/link";
import { dietOf, perServing, totalMin, type DietType } from "@/lib/recipe-math";
import { href, t, tx } from "@/lib/i18n";
import type { Lang, Recipe } from "@/lib/types";
import { DishArt } from "./DishArt";
import { Icon } from "./Icon";

/** The green or red square-and-dot used on Indian food packaging. */
export function DietDot({ type, size = 16 }: { type: DietType; size?: number }) {
  const color = type === "veg" ? "var(--color-leaf)" : type === "egg" ? "#c98a12" : "var(--color-nonveg)";
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
      <rect x="1" y="1" width="14" height="14" rx="2" fill="#fff" stroke={color} strokeWidth="1.6" />
      {type === "nonveg" ? <path d="M8 4l4 7H4z" fill={color} /> : <circle cx="8" cy="8" r="3.6" fill={color} />}
    </svg>
  );
}

export function ChefHats({ level, lang }: { level: 1 | 2 | 3; lang: Lang }) {
  const label = t(lang, level === 1 ? "difficulty1" : level === 2 ? "difficulty2" : "difficulty3");
  return (
    <span className="inline-flex items-center gap-1" title={label}>
      <span aria-hidden="true" className="tracking-tighter">
        {[1, 2, 3].map((i) => (
          <span key={i} className={i <= level ? "text-ink" : "text-line"}>
            ●
          </span>
        ))}
      </span>
      <span>{label}</span>
    </span>
  );
}

export function RecipeCard({ recipe, lang, wide = false }: { recipe: Recipe; lang: Lang; wide?: boolean }) {
  const diet = dietOf(recipe);
  const kcal = perServing(recipe).kcal;
  return (
    <Link
      href={href(lang, `/recipe/${recipe.slug}`)}
      className={`block overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper ${
        wide ? "w-full" : "w-[15.5rem] shrink-0"
      }`}
    >
      <DishArt recipe={recipe} className="block aspect-[20/13] w-full" />
      <div className="p-3">
        <div className="flex items-start gap-2">
          <span className="mt-1.5">
            <DietDot type={diet.type} />
          </span>
          <h3 className="text-[1.05rem] font-semibold leading-snug">{tx(lang, recipe.title)}</h3>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-soft">
          <span className="inline-flex items-center gap-1">
            <Icon name="clock" size={15} />
            {totalMin(recipe)} {t(lang, "min")}
          </span>
          <ChefHats level={recipe.difficulty} lang={lang} />
          <span className="inline-flex items-center gap-1">
            <Icon name="flame" size={15} />
            {Math.round(kcal / 5) * 5} {t(lang, "kcal")}
          </span>
        </div>
      </div>
    </Link>
  );
}

/** Ad slot placeholder. Real ads load after content, never in cook mode. */
export function AdSlot({ lang, compact = false }: { lang: Lang; compact?: boolean }) {
  return (
    <aside
      aria-label={t(lang, "ad")}
      className={`flex items-center justify-center rounded-[var(--radius-card)] border border-dashed border-line bg-paper/60 text-center text-sm text-ink-soft ${
        compact ? "h-20" : "h-28"
      }`}
    >
      <span>
        <span className="mr-2 rounded bg-line px-1.5 py-0.5 text-xs font-semibold uppercase text-ink">{t(lang, "ad")}</span>
        {t(lang, "adPlaceholder")}
      </span>
    </aside>
  );
}

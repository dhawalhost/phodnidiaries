import { Link } from "react-router-dom";
import { useApp } from "../lib/AppContext";
import { href, t, tx } from "../lib/i18n";
import { totalMin } from "../lib/recipe-math";
import { PERSONAS, type DietType, type EnrichedRecipe, type Lang } from "../lib/types";
import { DishArt } from "./DishArt";
import { Icon } from "./Icon";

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

export function RecipeCard({
  recipe,
  lang,
  wide = false,
}: {
  recipe: EnrichedRecipe;
  lang: Lang;
  wide?: boolean;
}) {
  return (
    <Link
      to={href(lang, `/recipe/${recipe.slug}`)}
      className={`block overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper ${
        wide ? "w-full" : "w-[15.5rem] shrink-0"
      }`}
    >
      <div className="relative">
        <DishArt recipe={recipe} className="block aspect-[20/13] w-full" />
        {recipe.sponsoredBy && (
          <span className="absolute left-2 top-2 rounded-full bg-ink/85 px-2.5 py-0.5 text-xs font-semibold text-cream">
            {t(lang, "sponsoredBy")} {recipe.sponsoredBy}
          </span>
        )}
      </div>
      <div className="p-3">
        <div className="flex items-start gap-2">
          <span className="mt-1.5">
            <DietDot type={recipe.diet.type} />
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
            {recipe.nutrition.nutritionPending
              ? "—"
              : `${Math.round(recipe.nutrition.perServing.kcal / 5) * 5} ${t(lang, "kcal")}`}
          </span>
        </div>
      </div>
    </Link>
  );
}

export function AdSlot({ lang, compact = false }: { lang: Lang; compact?: boolean }) {
  return (
    <aside
      aria-label={t(lang, "ad")}
      className={`flex items-center justify-center rounded-[var(--radius-card)] border border-dashed border-line bg-paper/60 px-3 text-center text-sm text-ink-soft ${
        compact ? "h-20" : "h-28"
      }`}
    >
      <span>
        <span className="mr-2 rounded bg-line px-1.5 py-0.5 text-xs font-semibold uppercase text-ink">
          {t(lang, "ad")}
        </span>
        {t(lang, "adPlaceholder")}
      </span>
    </aside>
  );
}

export function SponsoredBanner({ recipe, lang }: { recipe: EnrichedRecipe; lang: Lang }) {
  return (
    <Link
      to={href(lang, `/recipe/${recipe.slug}`)}
      className="flex items-center gap-3 overflow-hidden rounded-[var(--radius-card)] border border-turmeric bg-turmeric-soft p-3"
    >
      <DishArt recipe={recipe} className="h-16 w-20 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold uppercase tracking-wide text-ink-soft">
          {t(lang, "sponsoredBy")} {recipe.sponsoredBy}
        </p>
        <p className="truncate text-base font-bold text-ink">{tx(lang, recipe.title)}</p>
        <p className="text-sm text-ink-soft">
          {totalMin(recipe)} {t(lang, "min")} · {Math.round(recipe.nutrition.perServing.kcal / 5) * 5} {t(lang, "kcal")}
        </p>
      </div>
      <Icon name="chevron-right" className="shrink-0 text-ink-soft" />
    </Link>
  );
}

export function AuthModal({ lang }: { lang: Lang }) {
  const { authOpen, closeAuth, completeAuth } = useApp();
  if (!authOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-4 sm:items-center"
      onClick={closeAuth}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-cream p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-2xl">{t(lang, "loginRequiredTitle")}</h2>
          <button type="button" onClick={closeAuth} aria-label={t(lang, "close")} className="p-1 text-ink-soft">
            <Icon name="x" />
          </button>
        </div>
        <p className="mt-2 text-sm text-ink-soft">{t(lang, "loginRequiredSub")}</p>
        <div className="mt-4 space-y-2">
          {(["meena", "dhawal"] as const).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => completeAuth(id)}
              className="flex h-12 w-full items-center justify-between rounded-full bg-ink px-5 font-semibold text-cream"
            >
              <span>
                {t(lang, "continueAs")} {PERSONAS[id].name}
              </span>
              <Icon name="chevron-right" size={18} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

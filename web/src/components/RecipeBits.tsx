import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../lib/AppContext";
import { href, t, tx } from "../lib/i18n";
import { totalMin } from "../lib/recipe-math";
import { type AdPlacement, type DietType, type EnrichedRecipe, type Lang } from "../lib/types";
import { AuthPanel } from "./AuthPanel";
import { DishArt } from "./DishArt";
import { Icon } from "./Icon";

export function DietDot({ type, size = 15 }: { type: DietType; size?: number }) {
  const color =
    type === "veg" ? "var(--color-leaf)" : type === "egg" ? "var(--color-egg)" : "var(--color-nonveg)";
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
      <rect x="1" y="1" width="14" height="14" rx="2" fill="#fff" stroke={color} strokeWidth="1.5" />
      {type === "nonveg" ? <path d="M8 4l4 7H4z" fill={color} /> : <circle cx="8" cy="8" r="3.4" fill={color} />}
    </svg>
  );
}

export function ChefHats({ level, lang }: { level: 1 | 2 | 3; lang: Lang }) {
  const label = t(lang, level === 1 ? "difficulty1" : level === 2 ? "difficulty2" : "difficulty3");
  return (
    <span className="inline-flex items-center gap-1.5 text-ink-soft" title={label}>
      <span aria-hidden="true" className="inline-flex gap-0.5">
        {[1, 2, 3].map((i) => (
          <span
            key={i}
            className={`inline-block h-1.5 w-1.5 rounded-full ${i <= level ? "bg-ink" : "bg-line-strong"}`}
          />
        ))}
      </span>
      <span>{label}</span>
    </span>
  );
}

export function MacroBar({
  protein,
  carbs,
  fat,
  className = "h-1.5",
}: {
  protein: number;
  carbs: number;
  fat: number;
  className?: string;
}) {
  const p = protein * 4;
  const c = carbs * 4;
  const f = fat * 9;
  const sum = p + c + f || 1;
  return (
    <div className={`flex overflow-hidden rounded-full bg-cream-deep ${className}`} aria-hidden="true">
      <div style={{ width: `${(p / sum) * 100}%` }} className="bg-leaf" />
      <div style={{ width: `${(c / sum) * 100}%` }} className="bg-turmeric" />
      <div style={{ width: `${(f / sum) * 100}%` }} className="bg-chilli" />
    </div>
  );
}

/**
 * Editorial Dish Card.
 * variant="editorial": vertical framed monograph card (zero text overlaid on photo).
 * variant="ledger": horizontal split editorial card for lists, zig-zag spreads, and desktop index.
 */
export function RecipeCard({
  recipe,
  lang,
  variant = "editorial",
  wide = false,
  showDescription = false,
  className = "",
}: {
  recipe: EnrichedRecipe;
  lang: Lang;
  variant?: "editorial" | "ledger";
  wide?: boolean;
  showDescription?: boolean;
  className?: string;
}) {
  const kcal = recipe.nutrition.nutritionPending
    ? "—"
    : `${Math.round(recipe.nutrition.perServing.kcal / 5) * 5}`;
  const isLedger = variant === "ledger";

  if (isLedger) {
    return (
      <Link
        to={href(lang, `/recipe/${recipe.slug}`)}
        className={`editorial-card group flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper sm:flex-row ${className}`}
      >
        <div className="aspect-[16/10] w-full shrink-0 overflow-hidden bg-cream-deep sm:aspect-[4/3] sm:w-44 lg:w-48">
          <DishArt recipe={recipe} className="h-full w-full" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-between p-4 sm:p-5">
          <div>
            <div className="flex items-center justify-between gap-2 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-ink-soft">
              <span className="inline-flex items-center gap-2">
                <DietDot type={recipe.diet.type} size={13} />
                {tx(lang, recipe.region)}
              </span>
              {recipe.sponsoredBy && (
                <span className="rounded-full bg-turmeric-soft px-2 py-0.5 text-[0.65rem] text-ink">
                  {t(lang, "sponsoredBy")} {recipe.sponsoredBy}
                </span>
              )}
            </div>
            <h3 className="mt-1.5 font-display text-[1.45rem] leading-snug text-ink transition-colors group-hover:text-chilli">
              {tx(lang, recipe.title)}
            </h3>
            <p className="mt-1 line-clamp-2 text-[0.95rem] leading-relaxed text-ink-soft">
              {tx(lang, recipe.description)}
            </p>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line pt-3 text-xs font-medium text-ink-soft">
            <span className="font-mono-num inline-flex items-center gap-1 text-ink">
              <Icon name="clock" size={14} className="text-ink-soft" />
              {totalMin(recipe)}m
            </span>
            <ChefHats level={recipe.difficulty} lang={lang} />
            <span className="font-mono-num ml-auto text-ink">
              {kcal} <span className="font-sans text-ink-soft">{t(lang, "kcal")}</span>
            </span>
          </div>
        </div>
      </Link>
    );
  }

  return (
    <Link
      to={href(lang, `/recipe/${recipe.slug}`)}
      className={`editorial-card group flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper ${
        wide ? "w-full" : "w-[17rem] shrink-0 sm:w-[19rem]"
      } ${className}`}
    >
      <div className="aspect-[4/3] w-full overflow-hidden bg-cream-deep">
        <DishArt recipe={recipe} className="h-full w-full" />
      </div>
      <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
        <div>
          <div className="flex items-center justify-between gap-2 text-[0.7rem] font-semibold uppercase tracking-[0.1em] text-ink-soft">
            <span className="inline-flex items-center gap-2">
              <DietDot type={recipe.diet.type} size={13} />
              {tx(lang, recipe.region)}
            </span>
            {recipe.nutrition.highProtein && (
              <span className="text-leaf">{t(lang, "filterProtein")}</span>
            )}
          </div>
          <h3 className="mt-2 font-display text-[1.4rem] leading-snug text-ink transition-colors group-hover:text-chilli">
            {tx(lang, recipe.title)}
          </h3>
          {showDescription && (
            <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-ink-soft">
              {tx(lang, recipe.description)}
            </p>
          )}
          {recipe.sponsoredBy && (
            <p className="mt-1 text-xs font-semibold text-turmeric">
              {t(lang, "sponsoredBy")} {recipe.sponsoredBy}
            </p>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-xs text-ink-soft">
          <div className="flex items-center gap-3">
            <span className="font-mono-num inline-flex items-center gap-1 text-ink">
              <Icon name="clock" size={14} className="text-ink-soft" />
              {totalMin(recipe)}m
            </span>
            <ChefHats level={recipe.difficulty} lang={lang} />
          </div>
          <span className="font-mono-num text-ink">
            {kcal} <span className="font-sans text-ink-soft">{t(lang, "kcal")}</span>
          </span>
        </div>
      </div>
    </Link>
  );
}

export function SkeletonCard() {
  return (
    <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper">
      <div className="skeleton-shimmer aspect-[4/3] w-full" />
      <div className="space-y-3 p-5">
        <div className="skeleton-shimmer h-3 w-24 rounded-full" />
        <div className="skeleton-shimmer h-6 w-3/4 rounded-lg" />
        <div className="skeleton-shimmer h-3 w-full rounded-full" />
      </div>
    </div>
  );
}

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>> & { requestNonPersonalizedAds?: number };
    googletag?: {
      cmd: Array<() => void>;
      pubads?: () => { setRequestNonPersonalizedAds: (v: number) => void };
      defineSlot?: (path: string, size: string | number[], id: string) => { addService: (s: unknown) => void } | null;
      enableServices?: () => void;
      display?: (id: string) => void;
    };
  }
}

let adsenseScriptLoaded = false;

/** Provider-agnostic calm ad slot (none | direct | adsense | gam). Never rendered in cook mode. */
export function AdSlot({
  lang,
  placement = "feed",
  compact = false,
  className = "",
}: {
  lang: Lang;
  placement?: AdPlacement;
  compact?: boolean;
  className?: string;
}) {
  const { ads, user } = useApp();
  const pushedRef = useRef(false);

  const slot = ads.slots?.find((s) => s.placement === placement);
  const active = Boolean(ads.enabled && slot && slot.enabled && slot.provider !== "none");
  const personalized = Boolean(user?.consentPersonalizedAds);
  const pubId = ads.adsensePublisherId?.trim() ?? "";
  const unitCode = slot?.unitCode?.trim() ?? "";

  useEffect(() => {
    if (!active || slot?.provider !== "adsense" || !pubId || !unitCode) return;
    const timer = window.setTimeout(() => {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.requestNonPersonalizedAds = personalized ? 0 : 1;
      if (!adsenseScriptLoaded) {
        adsenseScriptLoaded = true;
        const script = document.createElement("script");
        script.async = true;
        script.crossOrigin = "anonymous";
        script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(pubId)}`;
        document.head.appendChild(script);
      }
      if (!pushedRef.current) {
        pushedRef.current = true;
        try {
          window.adsbygoogle.push({});
        } catch {
          // ignore adblock or duplicate push errors
        }
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [active, slot?.provider, pubId, unitCode, personalized]);

  useEffect(() => {
    if (!active || slot?.provider !== "gam" || !unitCode) return;
    const timer = window.setTimeout(() => {
      window.googletag = window.googletag || { cmd: [] };
      const divId = `gpt-${placement}`;
      window.googletag.cmd.push(() => {
        try {
          window.googletag?.pubads?.().setRequestNonPersonalizedAds(personalized ? 0 : 1);
          window.googletag?.display?.(divId);
        } catch {
          // ignore if GPT script not loaded
        }
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [active, slot?.provider, unitCode, placement, personalized]);

  if (!active || !slot) {
    return null;
  }

  if (slot.provider === "direct") {
    const sponsor =
      ads.sponsors?.find((sp) => sp.placement === placement) ??
      ads.sponsors?.[0];
    if (!sponsor) return null;
    const tagline = tx(lang, sponsor.tagline);
    const cta = tx(lang, sponsor.cta) || (lang === "hi" ? "अधिक जानें" : "Learn more");
    return (
      <aside
        aria-label={`${t(lang, "ad")} — ${sponsor.brandName}`}
        className={`flex flex-col justify-between rounded-2xl border border-turmeric/40 bg-turmeric-soft px-5 ${
          compact ? "py-4" : "py-6"
        } ${className}`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <span className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-ink-soft">
              {t(lang, "ad")} · {t(lang, "sponsoredBy")} {sponsor.brandName}
            </span>
            <p className="mt-1 font-display text-xl leading-snug text-ink">
              {sponsor.campaignLabel || sponsor.brandName}
            </p>
            {tagline && <p className="mt-1 text-sm text-ink-soft">{tagline}</p>}
          </div>
          <a
            href={sponsor.targetUrl}
            target="_blank"
            rel="sponsored noopener noreferrer"
            className="press-tactile shrink-0 rounded-full border border-ink bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-ink hover:text-paper"
          >
            {cta}
          </a>
        </div>
      </aside>
    );
  }

  if (slot.provider === "adsense") {
    if (!pubId || !unitCode) return null;
    return (
      <aside
        aria-label={t(lang, "ad")}
        className={`overflow-hidden rounded-2xl border border-line bg-cream-deep/55 px-4 text-center ${
          compact ? "py-3" : "py-5"
        } ${className}`}
      >
        <span className="mb-2 block text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-ink-soft">
          {t(lang, "ad")}
        </span>
        <ins
          className="adsbygoogle block"
          style={{ display: "block" }}
          data-ad-client={pubId}
          data-ad-slot={unitCode}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      </aside>
    );
  }

  if (slot.provider === "gam") {
    if (!unitCode) return null;
    return (
      <aside
        aria-label={t(lang, "ad")}
        className={`overflow-hidden rounded-2xl border border-line bg-cream-deep/55 px-4 text-center ${
          compact ? "py-3" : "py-5"
        } ${className}`}
      >
        <span className="mb-2 block text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-ink-soft">
          {t(lang, "ad")}
        </span>
        <div id={`gpt-${placement}`} data-gam-unit={unitCode} className="min-h-[90px]" />
      </aside>
    );
  }

  return null;
}

export function SponsoredBanner({
  recipe,
  lang,
  className = "",
}: {
  recipe: EnrichedRecipe;
  lang: Lang;
  className?: string;
}) {
  return (
    <Link
      to={href(lang, `/recipe/${recipe.slug}`)}
      className={`editorial-card group flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-turmeric/40 bg-turmeric-soft sm:flex-row sm:items-center ${className}`}
    >
      <div className="aspect-[16/9] w-full shrink-0 overflow-hidden sm:aspect-[4/3] sm:w-48">
        <DishArt recipe={recipe} className="h-full w-full" />
      </div>
      <div className="flex flex-1 items-center justify-between gap-4 p-5 sm:p-6">
        <div className="min-w-0">
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
            {t(lang, "sponsoredBy")} {recipe.sponsoredBy}
          </p>
          <p className="mt-1 font-display text-2xl leading-tight text-ink group-hover:text-chilli">
            {tx(lang, recipe.title)}
          </p>
          <p className="mt-1 text-sm text-ink-soft">
            <span className="font-mono-num">{totalMin(recipe)}</span> {t(lang, "min")} ·{" "}
            <span className="font-mono-num">
              {Math.round(recipe.nutrition.perServing.kcal / 5) * 5}
            </span>{" "}
            {t(lang, "kcal")} {t(lang, "perPerson")}
          </p>
        </div>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-ink/15 bg-paper text-ink transition-transform group-hover:translate-x-1">
          <Icon name="chevron-right" size={18} />
        </span>
      </div>
    </Link>
  );
}

export function AuthModal({ lang }: { lang: Lang }) {
  const { authOpen, closeAuth } = useApp();
  if (!authOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/55 p-4 backdrop-blur-xs sm:items-center"
      onClick={closeAuth}
    >
      <div
        className="reveal max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-line bg-cream p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl text-ink">{t(lang, "loginRequiredTitle")}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{t(lang, "loginRequiredSub")}</p>
          </div>
          <button
            type="button"
            onClick={closeAuth}
            aria-label={t(lang, "close")}
            className="rounded-full p-1.5 text-ink-soft hover:bg-cream-deep hover:text-ink"
          >
            <Icon name="x" />
          </button>
        </div>
        <div className="mt-5">
          <AuthPanel lang={lang} />
        </div>
      </div>
    </div>
  );
}

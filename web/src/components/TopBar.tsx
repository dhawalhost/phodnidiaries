import { Link, useLocation } from "react-router-dom";
import { useApp } from "../lib/AppContext";
import { href, t, type StringKey } from "../lib/i18n";
import type { Lang } from "../lib/types";
import { Icon } from "./Icon";
import { Logo } from "./Logo";

const DESKTOP_LINKS: { path: string; key: StringKey }[] = [
  { path: "", key: "navHome" },
  { path: "/search", key: "navSearch" },
  { path: "/saved", key: "navSaved" },
  { path: "/profile", key: "navProfile" },
];

export function TopBar({ lang }: { lang: Lang }) {
  const { user, isSuperAdmin, openAuth } = useApp();
  const { pathname, search } = useLocation();
  const rest = pathname.replace(/^\/(en|hi)/, "");
  const other: Lang = lang === "en" ? "hi" : "en";
  const switchTo = pathname.replace(/^\/(en|hi)/, `/${other}`) + search;

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-cream/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-4 px-4 sm:px-6 lg:h-[4.5rem] lg:px-10">
        {/* Wordmark */}
        <Link to={href(lang)} className="flex shrink-0 items-center gap-2.5" aria-label={t(lang, "appName")}>
          <Logo size={32} />
          <span className="font-display text-[1.45rem] leading-none tracking-tight text-ink lg:text-[1.6rem]">
            {t(lang, "appName")}
          </span>
        </Link>

        {/* Desktop Centered Navigation */}
        <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
          {DESKTOP_LINKS.map((item) => {
            const active = item.path === "" ? rest === "" || rest === "/" : rest.startsWith(item.path);
            return (
              <Link
                key={item.path}
                to={href(lang, item.path)}
                aria-current={active ? "page" : undefined}
                className={`relative rounded-full px-4 py-2 text-[0.95rem] font-semibold transition-colors ${
                  active ? "text-ink" : "text-ink-soft hover:text-ink"
                }`}
              >
                {t(lang, item.key)}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-4 bottom-0.5 h-[2px] rounded-full bg-chilli"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="flex shrink-0 items-center gap-2.5">
          <Link
            to={switchTo}
            hrefLang={other}
            className="press-tactile flex h-9 items-center rounded-full border border-line-strong bg-paper px-3 text-xs font-semibold tracking-wide"
            aria-label={other === "hi" ? "हिंदी में देखें" : "View in English"}
          >
            <span className={lang === "en" ? "text-ink" : "text-ink-soft"}>EN</span>
            <span className="mx-1.5 text-line-strong">/</span>
            <span className={lang === "hi" ? "text-ink" : "text-ink-soft"}>हिं</span>
          </Link>

          {isSuperAdmin && (
            <Link
              to={href(lang, "/admin")}
              className={`press-tactile hidden h-9 items-center rounded-full border px-3.5 text-xs font-semibold lg:inline-flex ${
                rest.startsWith("/admin")
                  ? "border-ink bg-ink text-paper"
                  : "border-line-strong bg-paper text-ink hover:border-ink"
              }`}
            >
              {t(lang, "adminNavLabel")}
            </Link>
          )}

          {user ? (
            <Link
              to={href(lang, "/profile")}
              className="press-tactile hidden h-9 max-w-[9rem] items-center truncate rounded-full border border-line-strong bg-paper px-3.5 text-xs font-semibold text-ink hover:border-ink lg:inline-flex"
            >
              {user.displayName}
            </Link>
          ) : (
            <button
              type="button"
              onClick={openAuth}
              className="press-tactile hidden h-9 items-center rounded-full border border-line-strong bg-paper px-3.5 text-xs font-semibold text-ink hover:border-ink lg:inline-flex"
            >
              {t(lang, "authSignIn")}
            </button>
          )}

          <Link
            to={href(lang, "/add")}
            className={`press-tactile hidden h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold lg:inline-flex ${
              rest.startsWith("/add")
                ? "border border-chilli bg-chilli-soft text-chilli"
                : "bg-chilli text-paper hover:bg-chilli-dark"
            }`}
          >
            <Icon name="plus" size={16} />
            {t(lang, "addTitle")}
          </Link>
        </div>
      </div>
    </header>
  );
}

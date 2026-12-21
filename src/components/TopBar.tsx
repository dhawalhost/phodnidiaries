"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { href, t } from "@/lib/i18n";
import type { Lang } from "@/lib/types";
import { Logo } from "./Logo";

export function TopBar({ lang }: { lang: Lang }) {
  const pathname = usePathname() ?? `/${lang}`;
  const other: Lang = lang === "en" ? "hi" : "en";
  const switchTo = pathname.replace(/^\/(en|hi)/, `/${other}`);

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-cream/95 px-4 py-2.5 backdrop-blur">
      <Link href={href(lang)} className="flex items-center gap-2" aria-label={t(lang, "appName")}>
        <Logo />
        <span className="font-display text-[1.35rem] leading-none text-chilli">{t(lang, "appName")}</span>
      </Link>
      <div className="flex items-center gap-2">
        <span className="rounded-full bg-turmeric-soft px-2 py-0.5 text-xs font-semibold text-ink-soft">
          {t(lang, "prototypeBadge")}
        </span>
        <Link
          href={switchTo}
          hrefLang={other}
          className="flex h-9 items-center rounded-full border border-line bg-paper px-3 text-sm font-semibold"
          aria-label={other === "hi" ? "हिंदी में देखें" : "View in English"}
        >
          <span className={lang === "en" ? "text-ink" : "text-ink-soft"}>EN</span>
          <span className="mx-1.5 text-line">|</span>
          <span className={lang === "hi" ? "text-ink" : "text-ink-soft"}>हिं</span>
        </Link>
      </div>
    </header>
  );
}

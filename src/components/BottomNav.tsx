"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { href, t, type StringKey } from "@/lib/i18n";
import type { Lang } from "@/lib/types";
import { Icon, type IconName } from "./Icon";

const ITEMS: { path: string; key: StringKey; icon: IconName }[] = [
  { path: "", key: "navHome", icon: "home" },
  { path: "/search", key: "navSearch", icon: "search" },
  { path: "/add", key: "navAdd", icon: "plus" },
  { path: "/saved", key: "navSaved", icon: "heart" },
  { path: "/profile", key: "navProfile", icon: "user" },
];

export function BottomNav({ lang }: { lang: Lang }) {
  const pathname = usePathname() ?? "";
  const rest = pathname.replace(/^\/(en|hi)/, "");
  // Cook mode is full screen: no navigation.
  if (/\/recipe\/[^/]+\/cook/.test(rest)) return null;

  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md border-t border-line bg-paper pb-[env(safe-area-inset-bottom)]">
      <ul className="grid grid-cols-5">
        {ITEMS.map((item) => {
          const active = item.path === "" ? rest === "" || rest === "/" : rest.startsWith(item.path);
          const isAdd = item.path === "/add";
          return (
            <li key={item.path}>
              <Link
                href={href(lang, item.path)}
                aria-current={active ? "page" : undefined}
                className={`flex h-16 flex-col items-center justify-center gap-0.5 text-[0.8rem] font-semibold ${
                  active ? "text-chilli" : "text-ink-soft"
                }`}
              >
                {isAdd ? (
                  <span className="-my-1.5 flex h-9 w-9 items-center justify-center rounded-full bg-chilli text-cream">
                    <Icon name="plus" size={22} />
                  </span>
                ) : (
                  <Icon name={item.icon} size={24} filled={active} />
                )}
                <span>{t(lang, item.key)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import "@fontsource/mukta/400.css";
import "@fontsource/mukta/600.css";
import "@fontsource/mukta/700.css";
import "@fontsource/rozha-one/400.css";
import "../globals.css";
import { BottomNav } from "@/components/BottomNav";
import { TopBar } from "@/components/TopBar";
import { isLang, t } from "@/lib/i18n";
import { LANGS } from "@/lib/types";

export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  const l = isLang(lang) ? lang : "en";
  return {
    title: { default: t(l, "appName"), template: `%s · ${t(l, "appName")}` },
    description: t(l, "tagline"),
    manifest: "/manifest.webmanifest",
  };
}

export const viewport: Viewport = {
  themeColor: "#fff8ee",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return (
    <html lang={lang}>
      <body className="min-h-dvh">
        <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-cream shadow-[0_0_0_1px_var(--color-line)]">
          <TopBar lang={lang} />
          <main className="flex-1 pb-24">{children}</main>
          <BottomNav lang={lang} />
        </div>
      </body>
    </html>
  );
}

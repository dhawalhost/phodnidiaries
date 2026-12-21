import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isLang, t } from "@/lib/i18n";

export async function generateMetadata({ params }: PageProps<"/[lang]/profile">): Promise<Metadata> {
  const { lang } = await params;
  return { title: isLang(lang) ? t(lang, "profileTitle") : "Profile", robots: { index: false } };
}

export default async function ProfilePage({ params }: PageProps<"/[lang]/profile">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return (
    <div className="px-4 pt-5">
      <h1 className="font-display text-3xl">{t(lang, "profileTitle")}</h1>
      <h2 className="mt-5 font-bold">{t(lang, "language")}</h2>
      <div className="mt-2 flex gap-2">
        <Link
          href="/en/profile"
          className={`rounded-full border px-4 py-2 font-semibold ${lang === "en" ? "border-ink bg-ink text-cream" : "border-line bg-paper"}`}
        >
          English
        </Link>
        <Link
          href="/hi/profile"
          className={`rounded-full border px-4 py-2 font-semibold ${lang === "hi" ? "border-ink bg-ink text-cream" : "border-line bg-paper"}`}
        >
          हिंदी
        </Link>
      </div>
      <p className="mt-6 rounded-[var(--radius-card)] border border-dashed border-line p-4 text-ink-soft">{t(lang, "profileSoon")}</p>
    </div>
  );
}

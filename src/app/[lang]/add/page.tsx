import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { isLang, t } from "@/lib/i18n";

export async function generateMetadata({ params }: PageProps<"/[lang]/add">): Promise<Metadata> {
  const { lang } = await params;
  return { title: isLang(lang) ? t(lang, "addTitle") : "Add", robots: { index: false } };
}

const METHODS = [
  { en: "Paste text", hi: "टेक्स्ट पेस्ट करें" },
  { en: "Photo of a recipe", hi: "रेसिपी की फ़ोटो" },
  { en: "Website link", hi: "वेबसाइट लिंक" },
  { en: "Video link", hi: "वीडियो लिंक" },
];

export default async function AddPage({ params }: PageProps<"/[lang]/add">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return (
    <div className="px-4 pt-5">
      <h1 className="font-display text-3xl">{t(lang, "addTitle")}</h1>
      <p className="mt-2">{t(lang, "addSoon")}</p>
      <ul className="mt-5 grid grid-cols-2 gap-3">
        {METHODS.map((m) => (
          <li
            key={m.en}
            className="flex h-24 flex-col items-center justify-center gap-1 rounded-[var(--radius-card)] border border-dashed border-line bg-paper text-center font-semibold text-ink-soft"
          >
            <Icon name="plus" />
            {m[lang]}
          </li>
        ))}
      </ul>
      <p className="mt-4 rounded-full bg-turmeric-soft px-4 py-2 text-center text-sm font-semibold">{t(lang, "comingNext")}</p>
    </div>
  );
}

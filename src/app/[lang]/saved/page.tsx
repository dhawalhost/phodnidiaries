import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SavedView } from "@/components/SavedView";
import { isLang, t } from "@/lib/i18n";

export async function generateMetadata({ params }: PageProps<"/[lang]/saved">): Promise<Metadata> {
  const { lang } = await params;
  return { title: isLang(lang) ? t(lang, "savedTitle") : "Saved", robots: { index: false } };
}

export default async function SavedPage({ params }: PageProps<"/[lang]/saved">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return <SavedView lang={lang} />;
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SearchView } from "@/components/SearchView";
import { isLang, t } from "@/lib/i18n";

export async function generateMetadata({ params }: PageProps<"/[lang]/search">): Promise<Metadata> {
  const { lang } = await params;
  return { title: isLang(lang) ? t(lang, "searchTitle") : "Search" };
}

export default async function SearchPage({ params }: PageProps<"/[lang]/search">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return (
    <Suspense fallback={<div className="p-6">…</div>}>
      <SearchView lang={lang} />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CookMode } from "@/components/CookMode";
import { getRecipe, RECIPES } from "@/data/recipes";
import { isLang, tx } from "@/lib/i18n";
import { LANGS } from "@/lib/types";

export function generateStaticParams() {
  return LANGS.flatMap((lang) => RECIPES.map((r) => ({ lang, slug: r.slug })));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/recipe/[slug]/cook">): Promise<Metadata> {
  const { lang, slug } = await params;
  const recipe = getRecipe(slug);
  if (!recipe || !isLang(lang)) return {};
  return { title: tx(lang, recipe.title), robots: { index: false } };
}

export default async function CookPage({ params }: PageProps<"/[lang]/recipe/[slug]/cook">) {
  const { lang, slug } = await params;
  const recipe = getRecipe(slug);
  if (!recipe || !isLang(lang)) notFound();
  return (
    <Suspense fallback={<div className="p-6">…</div>}>
      <CookMode recipe={recipe} lang={lang} />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RecipeView } from "@/components/RecipeView";
import { getRecipe, RECIPES } from "@/data/recipes";
import { isLang, tx } from "@/lib/i18n";
import { getIngredient } from "@/data/ingredients";
import { displayAmount, perServing } from "@/lib/recipe-math";
import { LANGS } from "@/lib/types";

export function generateStaticParams() {
  return LANGS.flatMap((lang) => RECIPES.map((r) => ({ lang, slug: r.slug })));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/recipe/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  const recipe = getRecipe(slug);
  if (!recipe || !isLang(lang)) return {};
  return {
    title: tx(lang, recipe.title),
    description: tx(lang, recipe.description),
    alternates: { languages: { en: `/en/recipe/${slug}`, hi: `/hi/recipe/${slug}` } },
  };
}

export default async function RecipePage({ params }: PageProps<"/[lang]/recipe/[slug]">) {
  const { lang, slug } = await params;
  const recipe = getRecipe(slug);
  if (!recipe || !isLang(lang)) notFound();

  // Recipe structured data so Google can show time and calories in search.
  const p = perServing(recipe);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Recipe",
    name: tx(lang, recipe.title),
    description: tx(lang, recipe.description),
    author: { "@type": "Organization", name: recipe.author },
    prepTime: `PT${recipe.prepMin}M`,
    cookTime: `PT${recipe.cookMin}M`,
    totalTime: `PT${recipe.prepMin + recipe.cookMin}M`,
    recipeYield: String(recipe.baseServings),
    recipeCuisine: recipe.region.en,
    inLanguage: lang,
    nutrition: {
      "@type": "NutritionInformation",
      calories: `${Math.round(p.kcal)} calories`,
      proteinContent: `${Math.round(p.protein)} g`,
      carbohydrateContent: `${Math.round(p.carbs)} g`,
      fatContent: `${Math.round(p.fat)} g`,
    },
    recipeIngredient: recipe.groups.flatMap((g) =>
      g.items.map((i) => `${displayAmount(i, 1, lang).text} ${tx(lang, getIngredient(i.ing).name)}`),
    ),
    recipeInstructions: recipe.steps.map((s) => ({ "@type": "HowToStep", text: tx(lang, s.text) })),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <RecipeView recipe={recipe} lang={lang} />
    </>
  );
}

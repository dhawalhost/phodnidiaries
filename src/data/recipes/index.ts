import type { Recipe } from "@/lib/types";
import { chickenCurry } from "./chicken-curry";
import { dalTadka } from "./dal-tadka";
import { jeeraRice } from "./jeera-rice";
import { kandaPoha } from "./kanda-poha";
import { masalaOmelette } from "./masala-omelette";
import { paneerBhurji } from "./paneer-bhurji";

export const RECIPES: Recipe[] = [kandaPoha, dalTadka, jeeraRice, paneerBhurji, masalaOmelette, chickenCurry];

export function getRecipe(slug: string): Recipe | undefined {
  return RECIPES.find((r) => r.slug === slug);
}

import { describe, expect, it } from "vitest";
import { getIngredient } from "@/data/ingredients";
import { getRecipe, RECIPES } from "@/data/recipes";
import { GLOSSARY } from "@/data/glossary";
import {
  dietOf,
  displayAmount,
  isHighProtein,
  perServing,
  toGrams,
  totalsFor,
} from "@/lib/recipe-math";
import { kitchenMatches, normalise, searchRecipes } from "@/lib/search";

const recipe = (slug: string) => {
  const r = getRecipe(slug);
  if (!r) throw new Error(slug);
  return r;
};

describe("grams", () => {
  it("converts cups using density", () => {
    expect(toGrams(getIngredient("toor-dal"), 1, "cup")).toBeCloseTo(199.2, 1);
  });
  it("uses fixed piece weights", () => {
    expect(toGrams(getIngredient("egg"), 2, "piece")).toBe(100);
  });
});

describe("every recipe is well formed", () => {
  for (const r of RECIPES) {
    it(`${r.slug} converts every ingredient to grams`, () => {
      for (const g of r.groups) for (const item of g.items) expect(toGrams(getIngredient(item.ing), item.qty, item.unit)).toBeGreaterThan(0);
    });
    it(`${r.slug} has both languages and valid glossary terms`, () => {
      const ids = new Set(GLOSSARY.map((t) => t.id));
      for (const s of r.steps) {
        expect(s.text.en.length).toBeGreaterThan(5);
        expect(s.text.hi.length).toBeGreaterThan(5);
        for (const t of s.terms ?? []) expect(ids.has(t)).toBe(true);
      }
    });
    it(`${r.slug} step ingredients exist in the recipe`, () => {
      for (const s of r.steps)
        for (const u of s.uses ?? []) {
          const [id, g] = u.split("#");
          const groups = g === undefined ? r.groups : [r.groups[Number(g)]];
          expect(groups.flatMap((grp) => grp.items).some((i) => i.ing === id)).toBe(true);
        }
    });
    it(`${r.slug} has plausible calories per serving`, () => {
      const kcal = perServing(r).kcal;
      expect(kcal).toBeGreaterThan(80);
      expect(kcal).toBeLessThan(900);
    });
  }
});

describe("nutrition scaling", () => {
  it("keeps per-person nutrition fixed and scales the whole dish", () => {
    const r = recipe("dal-tadka");
    const per = perServing(r).kcal;
    expect(totalsFor(r, 8).kcal).toBeCloseTo(per * 8, 5);
    expect(totalsFor(r, 2).kcal).toBeCloseTo(per * 2, 5);
  });
});

describe("display amounts", () => {
  const r = recipe("masala-omelette");
  const egg = r.groups[0].items.find((i) => i.ing === "egg")!;
  it("never shows half an egg", () => {
    expect(displayAmount(egg, 1.5, "en").text).toBe("3");
    expect(displayAmount(egg, 0.25, "en").text).toBe("1");
  });
  it("uses kitchen fractions", () => {
    const dal = recipe("dal-tadka").groups[0].items[2]; // ½ tsp turmeric
    expect(displayAmount(dal, 1, "en").text).toBe("½ tsp");
    expect(displayAmount(dal, 1.5, "en").text).toBe("¾ tsp");
    expect(displayAmount(dal, 1, "hi").text).toBe("½ छोटा चम्मच");
  });
});

describe("labels", () => {
  it("knows veg, egg and non-veg", () => {
    expect(dietOf(recipe("dal-tadka")).type).toBe("veg");
    expect(dietOf(recipe("masala-omelette")).type).toBe("egg");
    expect(dietOf(recipe("chicken-curry")).type).toBe("nonveg");
  });
  it("flags dairy and peanut allergens", () => {
    expect(dietOf(recipe("paneer-bhurji")).allergens).toContain("dairy");
    expect(dietOf(recipe("kanda-poha")).allergens).toContain("peanuts");
  });
  it("paneer bhurji counts as high protein", () => {
    expect(isHighProtein(recipe("paneer-bhurji"))).toBe(true);
  });
});

describe("search", () => {
  it("matches Hinglish spellings and Hindi", () => {
    expect(searchRecipes(RECIPES, "daal")[0].slug).toBe("dal-tadka");
    expect(searchRecipes(RECIPES, "दाल")[0].slug).toBe("dal-tadka");
    expect(searchRecipes(RECIPES, "pohe")[0].slug).toBe("kanda-poha");
    expect(searchRecipes(RECIPES, "panir")[0].slug).toBe("paneer-bhurji");
  });
  it("finds recipes by ingredient", () => {
    expect(searchRecipes(RECIPES, "anda").map((r) => r.slug)).toContain("masala-omelette");
  });
  it("normalises doubled vowels", () => {
    expect(normalise("Jeera")).toBe(normalise("jira"));
  });
  it("ranks by fewest missing ingredients", () => {
    const top = kitchenMatches(RECIPES, ["egg", "onion", "tomato", "green-chilli", "coriander-leaves"])[0];
    expect(top.recipe.slug).toBe("masala-omelette");
    expect(top.missing).toEqual([]);
  });
});

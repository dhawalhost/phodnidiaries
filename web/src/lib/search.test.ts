import { describe, expect, it } from "vitest";
import { BHURJI, DAL, ING_MAP, OMELETTE, RECIPES } from "./__fixtures__/recipes";
import { applyFilters, EMPTY_SHEET } from "./filters";
import { kitchenMatches, mainIngredients, normalise, searchRecipes } from "./search";

const slugs = (rs: { slug: string }[]) => rs.map((r) => r.slug);

describe("normalise", () => {
  it("brings Hinglish spellings together", () => {
    expect(normalise("Jeera")).toBe(normalise("jira"));
    expect(normalise("Daal")).toBe("dal");
    expect(normalise("Paneer")).toBe(normalise("panir"));
  });
});

describe("searchRecipes", () => {
  it("matches English, Hinglish and Devanagari", () => {
    expect(slugs(searchRecipes(RECIPES, ING_MAP, "daal"))[0]).toBe("dal-tadka");
    expect(slugs(searchRecipes(RECIPES, ING_MAP, "दाल"))[0]).toBe("dal-tadka");
    expect(slugs(searchRecipes(RECIPES, ING_MAP, "panir"))[0]).toBe("paneer-bhurji");
  });
  it("matches the start of words, not the middle", () => {
    // "anda" (egg) must not match "kanda" (onion)
    expect(slugs(searchRecipes(RECIPES, ING_MAP, "pan"))[0]).toBe("paneer-bhurji");
  });
  it("finds recipes by ingredient alias", () => {
    expect(slugs(searchRecipes(RECIPES, ING_MAP, "anda"))).toEqual(["masala-omelette"]);
    expect(slugs(searchRecipes(RECIPES, ING_MAP, "arhar"))).toEqual(["dal-tadka"]);
  });
  it("needs every word to match and ranks title matches first", () => {
    expect(searchRecipes(RECIPES, ING_MAP, "paneer egg")).toEqual([]);
    expect(slugs(searchRecipes(RECIPES, ING_MAP, "onion")).sort()).toEqual(["dal-tadka", "masala-omelette"]);
  });
  it("returns everything for an empty query", () => {
    expect(searchRecipes(RECIPES, ING_MAP, "  ")).toHaveLength(3);
  });
});

describe("What's in my kitchen", () => {
  it("ignores pantry staples", () => {
    expect(mainIngredients(DAL, ING_MAP).sort()).toEqual(["onion", "toor-dal"]);
  });
  it("ranks by fewest missing ingredients", () => {
    const [top, ...rest] = kitchenMatches(RECIPES, ING_MAP, ["egg", "onion"]);
    expect(top.recipe.slug).toBe("masala-omelette");
    expect(top.missing).toEqual([]);
    expect(rest.map((m) => m.missing.length)).toEqual([1, 1]);
  });
});

describe("filters", () => {
  it("filters by diet and labels", () => {
    expect(slugs(applyFilters(RECIPES, ["veg"])).sort()).toEqual(["dal-tadka", "paneer-bhurji"]);
    expect(slugs(applyFilters(RECIPES, ["egg"]))).toEqual(["masala-omelette"]);
    expect(slugs(applyFilters(RECIPES, ["jain"]))).toEqual(["paneer-bhurji"]);
    expect(slugs(applyFilters(RECIPES, ["protein"]))).toEqual(["paneer-bhurji"]);
    expect(slugs(applyFilters(RECIPES, ["veg", "quick"]))).toEqual(["paneer-bhurji"]);
  });
  it("applies the filter sheet", () => {
    expect(slugs(applyFilters(RECIPES, [], { ...EMPTY_SHEET, maxKcal: 250 }))).toEqual([OMELETTE.slug]);
    expect(slugs(applyFilters(RECIPES, [], { ...EMPTY_SHEET, region: "punjabi" }))).toEqual([BHURJI.slug]);
    expect(slugs(applyFilters(RECIPES, [], { ...EMPTY_SHEET, maxMin: 20 }))).toEqual(["masala-omelette", "paneer-bhurji"]);
  });
});

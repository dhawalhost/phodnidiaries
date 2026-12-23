import { describe, expect, it } from "vitest";
import { ING_MAP } from "./__fixtures__/recipes";
import { calculateRecipeNutrition, displayAmount, fmtNutrient, gramsText, toGrams, totalsFor } from "./recipe-math";
import type { Nutrients, Recipe } from "./types";

const dal = ING_MAP["toor-dal"];
const egg = ING_MAP["egg"];
const onion = ING_MAP["onion"];
const turmeric = ING_MAP["turmeric"];

describe("toGrams", () => {
  it("uses density for cups and spoons", () => {
    expect(toGrams(dal, 1, "cup")).toBeCloseTo(199.2, 1);
    expect(toGrams(turmeric, 1, "tsp")).toBeCloseTo(3, 5);
  });
  it("uses fixed piece weights", () => {
    expect(toGrams(egg, 2, "piece")).toBe(100);
    expect(toGrams(egg, 50, "g")).toBe(50);
  });
});

describe("displayAmount", () => {
  it("never shows part of an egg", () => {
    expect(displayAmount({ ing: "egg", qty: 2, unit: "piece" }, egg, 0.25, "en").text).toBe("1");
    expect(displayAmount({ ing: "egg", qty: 2, unit: "piece" }, egg, 1.5, "en").text).toBe("3");
  });
  it("halves onions and names the size", () => {
    expect(displayAmount({ ing: "onion", qty: 1, unit: "piece" }, onion, 1.5, "en").text).toBe("1½ medium");
    expect(displayAmount({ ing: "onion", qty: 1, unit: "piece" }, onion, 1, "hi").text).toBe("1 मध्यम");
  });
  it("uses kitchen fractions in both languages", () => {
    const item = { ing: "turmeric", qty: 0.5, unit: "tsp" as const };
    expect(displayAmount(item, turmeric, 1, "en").text).toBe("½ tsp");
    expect(displayAmount(item, turmeric, 1.5, "en").text).toBe("¾ tsp");
    expect(displayAmount(item, turmeric, 1, "hi").text).toBe("½ छोटा चम्मच");
    expect(displayAmount({ ing: "toor-dal", qty: 1, unit: "cup" }, dal, 2, "en").text).toBe("2 cups");
  });
  it("flags amounts rounded by more than 15%", () => {
    const item = { ing: "turmeric", qty: 0.5, unit: "tsp" as const };
    expect(displayAmount(item, turmeric, 1, "en").approx).toBe(false);
    expect(displayAmount(item, turmeric, 0.25, "en").approx).toBe(true); // ⅛ tsp shown as ¼
  });
  it("gives grams for the amount actually shown", () => {
    expect(displayAmount({ ing: "toor-dal", qty: 1, unit: "cup" }, dal, 1, "en").grams).toBeCloseTo(199.2, 1);
    expect(gramsText(199.2, "en")).toBe("200 g");
    expect(gramsText(3, "hi")).toBe("3 ग्राम");
  });
});

describe("nutrition", () => {
  const per: Nutrients = { kcal: 200, protein: 10, carbs: 25, fat: 6, satFat: 2, fibre: 4, sugar: 2, sodium: 400, iron: 2, calcium: 80, vitC: 5 };
  it("scales the whole dish and keeps per-person values", () => {
    expect(totalsFor(per, 4).kcal).toBe(800);
    expect(totalsFor(per, 1).protein).toBe(10);
  });
  it("rounds for display", () => {
    expect(fmtNutrient("kcal", 202)).toBe("200");
    expect(fmtNutrient("protein", 12.34)).toBe("12");
    expect(fmtNutrient("iron", 3.46)).toBe("3.5");
    expect(fmtNutrient("sodium", 595.4)).toBe("595");
  });
  it("hides nutrition when too much of the recipe is unmatched", () => {
    const base = { baseServings: 2, groups: [] } as unknown as Recipe;
    const ok = calculateRecipeNutrition(
      { ...base, groups: [{ name: { en: "", hi: "" }, items: [{ ing: "egg", qty: 2, unit: "piece" }] }] },
      ING_MAP,
    );
    expect(ok.pending).toBe(false);
    expect(ok.perServing.kcal).toBeCloseTo(71.5, 1);
    const unknown = calculateRecipeNutrition(
      {
        ...base,
        groups: [{ name: { en: "", hi: "" }, items: [{ ing: "egg", qty: 1, unit: "piece" }, { ing: "mystery", qty: 200, unit: "g" }] }],
      },
      ING_MAP,
    );
    expect(unknown.pending).toBe(true);
  });
});

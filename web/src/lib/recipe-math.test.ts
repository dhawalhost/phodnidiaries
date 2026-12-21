import { describe, expect, it } from "vitest";
import { displayAmount, fmtNutrient, totalsFor } from "./recipe-math";
import type { Ingredient, Nutrients } from "./types";

const egg: Ingredient = {
  id: "egg",
  name: { en: "Egg", hi: "अंडा" },
  aliases: ["anda"],
  group: "protein",
  per100g: { kcal: 155, protein: 13, carbs: 1.1, fat: 11, satFat: 3.3, fibre: 0, sugar: 1.1, sodium: 124, iron: 1.8, calcium: 56, vitC: 0 },
  source: "USDA FDC",
  flags: ["egg"],
  allergens: ["egg"],
  gramsPer: { piece: 50 },
};

describe("frontend recipe-math", () => {
  it("rounds eggs to whole numbers", () => {
    expect(displayAmount({ ing: "egg", qty: 2, unit: "piece" }, egg, 0.25, "en").text).toBe("1");
    expect(displayAmount({ ing: "egg", qty: 2, unit: "piece" }, egg, 1.5, "en").text).toBe("3");
  });

  it("scales totals linearly", () => {
    const per: Nutrients = { kcal: 200, protein: 10, carbs: 25, fat: 6, satFat: 2, fibre: 4, sugar: 2, sodium: 400, iron: 2, calcium: 80, vitC: 5 };
    expect(totalsFor(per, 4).kcal).toBe(800);
    expect(fmtNutrient("kcal", 202)).toBe("200");
  });
});

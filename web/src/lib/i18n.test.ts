import { describe, expect, it } from "vitest";
import { allStringKeys, t } from "./i18n";

describe("bilingual i18n", () => {
  it("has non-empty English and Hindi strings for every key", () => {
    for (const key of allStringKeys()) {
      expect(t("en", key).trim().length, `en missing for ${key}`).toBeGreaterThan(0);
      expect(t("hi", key).trim().length, `hi missing for ${key}`).toBeGreaterThan(0);
    }
  });
});

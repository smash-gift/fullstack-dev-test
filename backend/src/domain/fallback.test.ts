import { CATEGORIES } from "@gift/contracts";
import { describe, expect, it } from "vitest";
import { seededRandom } from "../../test/helpers/seeded-random.js";
import { FALLBACK_CATALOG, getFallback, matchOccasion } from "./fallback.js";
import { filterMessages, MessageSchema } from "./message-rules.js";

describe("matchOccasion", () => {
  it.each([
    ["Birthday", "birthday"],
    ["bday", "birthday"],
    ["B-Day", "birthday"],
    ["Birthday party", "birthday"],
    ["  BIRTHDAY!  ", "birthday"],
    ["Wedding", "wedding"],
    ["Thank you", "thank_you"],
    ["thanks", "thank_you"],
    ["Thank-you", "thank_you"],
    ["Graduation", "graduation"],
    ["New baby", "new_baby"],
    ["Get well", "get_well"],
    ["Get well soon.", "get_well"],
    ["Sympathy", "sympathy"],
    ["Condolences", "sympathy"],
    ["loss", "sympathy"],
    ["Funeral", "sympathy"],
  ])("maps %j to %s", (occasion, category) => {
    expect(matchOccasion(occasion)).toBe(category);
  });

  it.each(["Retirement", "Aniversário", "weight loss", "constructor", "..."])(
    "maps %j to general",
    (occasion) => {
      expect(matchOccasion(occasion)).toBe("general");
    },
  );
});

describe("FALLBACK_CATALOG", () => {
  it("has a list for every category and no extra key", () => {
    expect(Object.keys(FALLBACK_CATALOG).sort()).toEqual([...CATEGORIES].sort());
  });

  it.each(CATEGORIES)("has at least 3 valid, distinct messages for %s", (category) => {
    const messages = FALLBACK_CATALOG[category];
    expect(messages.length).toBeGreaterThanOrEqual(3);
    for (const message of messages) {
      expect(MessageSchema.safeParse(message).error?.issues, message).toBeUndefined();
    }
    expect(filterMessages([...messages])).toEqual(messages);
  });

  it.each(["general", "sympathy"] as const)("keeps %s free of festive wording", (category) => {
    for (const message of FALLBACK_CATALOG[category]) {
      expect(message).not.toMatch(/celebrat|enjoy|happy|congrat|party|fun\b/i);
    }
  });
});

describe("getFallback", () => {
  it("returns 3 distinct messages from the matched list", () => {
    const random = seededRandom(7);
    for (let i = 0; i < 50; i++) {
      const { category, suggestions } = getFallback("bday", random);
      expect(category).toBe("birthday");
      expect(new Set(suggestions).size).toBe(3);
      expect(FALLBACK_CATALOG.birthday).toEqual(expect.arrayContaining(suggestions));
    }
  });

  it("samples with the injected random source", () => {
    expect(getFallback("bday", seededRandom(3))).toEqual(getFallback("bday", seededRandom(3)));
    expect(getFallback("bday", { next: () => 0 }).suggestions).toEqual(
      FALLBACK_CATALOG.birthday.slice(0, 3),
    );
    expect(getFallback("bday", { next: () => 0.999999 }).suggestions[0]).toBe(
      FALLBACK_CATALOG.birthday.at(-1),
    );
  });
});

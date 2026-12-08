import { CATEGORIES } from "@gift/contracts";
import { describe, expect, it } from "vitest";
import { errorMessage, fallbackTitle, invalidFields } from "./presenters";

const GENERIC = "We couldn't get suggestions right now. Please try again.";

describe("fallbackTitle", () => {
  it.each([
    ["birthday", "Popular messages for birthdays"],
    ["wedding", "Popular messages for weddings"],
    ["thank_you", "Popular messages for thank-you notes"],
    ["graduation", "Popular messages for graduations"],
    ["new_baby", "Popular messages for new babies"],
    ["get_well", "Popular messages for get-well wishes"],
    ["sympathy", "Popular messages for sympathy cards"],
    ["general", "Classic messages you can use"],
  ] as const)("titles %s", (category, title) => {
    expect(fallbackTitle(category)).toBe(title);
  });

  it("covers every category in the contract", () => {
    for (const category of CATEGORIES) expect(fallbackTitle(category)).toBeTruthy();
  });
});

describe("errorMessage", () => {
  it("tells how long to wait when rate limited", () => {
    expect(errorMessage({ code: "RATE_LIMITED", retryAfterSeconds: 12 })).toBe(
      "You're going a bit fast. Try again in 12 seconds.",
    );
  });

  it("assumes a full window when Retry-After is unknown", () => {
    expect(errorMessage({ code: "RATE_LIMITED" })).toBe(
      "You're going a bit fast. Try again in 60 seconds.",
    );
  });

  it.each(["INTERNAL_ERROR", "UPSTREAM_UNAVAILABLE", "NETWORK", "TIMEOUT"] as const)(
    "uses the generic message for %s",
    (code) => {
      expect(errorMessage({ code })).toBe(GENERIC);
    },
  );

  it("leaves invalid fields to the inline errors", () => {
    expect(errorMessage({ code: "INVALID_INPUT", fields: ["occasion"] })).toBeNull();
  });

  it("falls back to the generic message when no known field is named", () => {
    expect(errorMessage({ code: "INVALID_INPUT", fields: ["regenerate"] })).toBe(GENERIC);
    expect(errorMessage({ code: "INVALID_INPUT" })).toBe(GENERIC);
  });
});

describe("invalidFields", () => {
  it("keeps only the fields the form has", () => {
    expect(
      invalidFields({ code: "INVALID_INPUT", fields: ["relationship", "regenerate"] }),
    ).toEqual(["relationship"]);
    expect(invalidFields({ code: "NETWORK" })).toEqual([]);
  });
});

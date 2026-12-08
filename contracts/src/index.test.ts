import { describe, expect, it } from "vitest";
import {
  CATEGORIES,
  ERROR_CODES,
  ErrorResponseSchema,
  OCCASION_KEYS,
  SuggestionRequestSchema,
  SuggestionResponseSchema,
} from "./index.js";

const valid = { occasion: "Birthday", relationship: "Friend" };
const requestId = "3f8e2a1c-9b4d-4e6f-8a2b-1c3d5e7f9a0b";

function invalidFields(input: unknown): string[] {
  const result = SuggestionRequestSchema.safeParse(input);
  expect(result.success).toBe(false);
  return [...new Set(result.error?.issues.map((issue) => issue.path.join(".")))];
}

describe("SuggestionRequestSchema", () => {
  it("accepts a valid request and defaults regenerate to false", () => {
    expect(SuggestionRequestSchema.parse(valid)).toEqual({ ...valid, regenerate: false });
  });

  it("keeps an explicit regenerate flag", () => {
    expect(SuggestionRequestSchema.parse({ ...valid, regenerate: true }).regenerate).toBe(true);
  });

  it("trims and collapses inner whitespace", () => {
    const parsed = SuggestionRequestSchema.parse({
      occasion: "  New \t\n  baby ",
      relationship: " Friend ",
    });
    expect(parsed).toMatchObject({ occasion: "New baby", relationship: "Friend" });
  });

  it.each(["Mother\u2019s Day", "Mother\u2018s Day"])(
    "turns the curly apostrophe in %j into a straight one",
    (value) => {
      const parsed = SuggestionRequestSchema.parse({ occasion: value, relationship: value });
      expect(parsed).toMatchObject({ occasion: "Mother's Day", relationship: "Mother's Day" });
    },
  );

  it.each([
    "Aniversário",
    "Aniversário",
    "誕生日",
    "जन्मदिन",
    "50th birthday",
    "Mother's Day",
    "Get-well & thanks, Dr.",
    "ab",
    "a".repeat(50),
  ])("accepts %j", (occasion) => {
    expect(SuggestionRequestSchema.safeParse({ ...valid, occasion }).success).toBe(true);
  });

  it.each([
    "",
    "   ",
    "a",
    " a ",
    "a".repeat(51),
    "<script>",
    "Birthday!",
    "Party 🎉",
    "[Name]",
    'Say "hi"',
    "a_b",
    "a/b",
  ])("rejects %j in either field", (value) => {
    expect(invalidFields({ ...valid, occasion: value })).toEqual(["occasion"]);
    expect(invalidFields({ ...valid, relationship: value })).toEqual(["relationship"]);
  });

  it("applies the length limit after normalization", () => {
    const occasion = `  ${"a".repeat(25)}     ${"b".repeat(24)}  `;
    expect(SuggestionRequestSchema.safeParse({ ...valid, occasion }).success).toBe(true);
  });

  it("requires both fields", () => {
    expect(invalidFields({})).toEqual(["occasion", "relationship"]);
  });

  it("rejects non-string fields and a non-boolean regenerate", () => {
    expect(invalidFields({ ...valid, occasion: 42 })).toEqual(["occasion"]);
    expect(invalidFields({ ...valid, regenerate: "true" })).toEqual(["regenerate"]);
  });

  it("explains the length and character rules", () => {
    const messages = (occasion: string) =>
      SuggestionRequestSchema.safeParse({ ...valid, occasion }).error?.issues.map((i) => i.message);
    expect(messages("a")).toEqual(["Use 2 to 50 characters"]);
    expect(messages("Hi!")).toEqual(["Use only letters, numbers, spaces and ' - & , ."]);
  });
});

describe("SuggestionResponseSchema", () => {
  const response = { suggestions: ["One message.", "Two message."], source: "llm", requestId };

  it("accepts an LLM response and a fallback response", () => {
    expect(SuggestionResponseSchema.safeParse(response).success).toBe(true);
    const fallback = { ...response, source: "fallback", category: "general" };
    expect(SuggestionResponseSchema.parse(fallback).category).toBe("general");
  });

  it.each([
    { suggestions: ["Only one."] },
    { suggestions: ["1", "2", "3", "4"] },
    { source: "cache" },
    { category: "anniversary" },
    { requestId: "nope" },
  ])("rejects %j", (override) => {
    expect(SuggestionResponseSchema.safeParse({ ...response, ...override }).success).toBe(false);
  });
});

describe("ErrorResponseSchema", () => {
  it.each(ERROR_CODES)("accepts the %s code", (code) => {
    const body = { error: { code, message: "Nope" }, requestId };
    expect(ErrorResponseSchema.safeParse(body).success).toBe(true);
  });

  it("keeps the invalid field names", () => {
    const body = {
      error: { code: "INVALID_INPUT", message: "Nope", fields: ["occasion"] },
      requestId,
    };
    expect(ErrorResponseSchema.parse(body).error.fields).toEqual(["occasion"]);
  });

  it("rejects an unknown code", () => {
    const body = { error: { code: "LLM_TIMEOUT", message: "Nope" }, requestId };
    expect(ErrorResponseSchema.safeParse(body).success).toBe(false);
  });
});

describe("catalog keys", () => {
  it("lists the seven occasions, plus general as a category", () => {
    expect(OCCASION_KEYS).toHaveLength(7);
    expect(CATEGORIES).toEqual([...OCCASION_KEYS, "general"]);
  });
});

import { describe, expect, it } from "vitest";
import { parseOutput } from "../src/llm/output.js";
import { LlmError } from "../src/llm/provider.js";

describe("parseOutput", () => {
  it("accepts valid JSON with 3 suggestions", () => {
    expect(parseOutput(JSON.stringify({ suggestions: ["a", "b", "c"] }))).toEqual(["a", "b", "c"]);
  });

  it("removes duplicates and keeps at most 3", () => {
    expect(parseOutput(JSON.stringify({ suggestions: ["a", "a", "b", "c", "d"] }))).toEqual(["a", "b", "c"]);
  });

  it("drops invalid items and keeps the valid ones when at least 2 remain", () => {
    const text = JSON.stringify({ suggestions: [" a ", "", "x".repeat(500), 42, null, "b"] });

    expect(parseOutput(text)).toEqual(["a", "b"]);
  });

  it.each([
    ["empty response", undefined],
    ["non-JSON text", "Sure! Here are some messages"],
    ["wrong shape", JSON.stringify({ messages: ["a", "b"] })],
    ["suggestions not an array", JSON.stringify({ suggestions: "a, b, c" })],
    ["only one distinct suggestion", JSON.stringify({ suggestions: ["a", "a"] })],
    ["only one valid suggestion", JSON.stringify({ suggestions: ["a", "x".repeat(500), ""] })],
  ])("throws invalid_output for %s", (_label, text) => {
    expect(() => parseOutput(text)).toThrow(expect.objectContaining({ kind: "invalid_output" }) as LlmError);
  });
});

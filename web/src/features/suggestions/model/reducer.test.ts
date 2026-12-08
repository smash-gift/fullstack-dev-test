import { describe, expect, it } from "vitest";
import { suggestionReducer } from "./reducer";
import type { SuggestionState } from "./state";

const request = { occasion: "Birthday", relationship: "Friend", regenerate: false };
const loading: SuggestionState = { status: "loading", request };
const requestId = "3f0c8a52-6c0e-4a4b-9d2f-0a6c2f0f6b11";
const suggestions = ["First message here.", "Second message here."];

describe("suggestionReducer", () => {
  it("starts loading on submit", () => {
    expect(suggestionReducer({ status: "idle" }, { type: "submitted", request })).toEqual(loading);
  });

  it("moves to success for LLM messages", () => {
    const response = { suggestions, source: "llm" as const, requestId };
    expect(suggestionReducer(loading, { type: "succeeded", response })).toEqual({
      status: "success",
      request,
      suggestions,
    });
  });

  it("moves to fallback, defaulting the category to general", () => {
    const response = { suggestions, source: "fallback" as const, requestId };
    expect(suggestionReducer(loading, { type: "succeeded", response })).toEqual({
      status: "fallback",
      request,
      suggestions,
      category: "general",
    });
  });

  it("moves to error", () => {
    const error = { code: "NETWORK" as const };
    expect(suggestionReducer(loading, { type: "failed", error })).toEqual({
      status: "error",
      request,
      error,
    });
  });

  it("ignores results when nothing is loading", () => {
    const idle: SuggestionState = { status: "idle" };
    expect(suggestionReducer(idle, { type: "failed", error: { code: "NETWORK" } })).toBe(idle);
  });
});

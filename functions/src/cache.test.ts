import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SUGGESTION_TTL_MS, clearSuggestionCache } from "./cache";
import type { ParsedInput } from "./catalog";
import { fallbackSuggestions } from "./fallback";
import { suggestMessages } from "./suggest";

const birthdayFriend = {
  occasion: "birthday",
  relationship: "friend",
  language: "en",
} satisfies ParsedInput;

const llmLines = ["Have a bright birthday.", "Enjoy the day.", "A gift for a good friend."];

beforeEach(() => {
  clearSuggestionCache();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  clearSuggestionCache();
});

describe("suggestion cache", () => {
  it("returns the stored LLM lines for the same occasion, relationship, and language", async () => {
    const callLlm = vi.fn(async () => llmLines);

    const first = await suggestMessages(
      { occasion: " Birthday ", relationship: "friend", language: "EN" },
      callLlm,
    );
    const second = await suggestMessages(birthdayFriend, callLlm);

    expect(first).toEqual({ suggestions: llmLines, source: "llm" });
    expect(second).toEqual(first);
    expect(callLlm).toHaveBeenCalledTimes(1);
  });

  it("calls the model again after the one hour TTL", async () => {
    const start = 1_700_000_000_000;
    vi.spyOn(Date, "now").mockReturnValue(start);
    const callLlm = vi.fn(async () => llmLines);

    await suggestMessages(birthdayFriend, callLlm);
    vi.mocked(Date.now).mockReturnValue(start + SUGGESTION_TTL_MS - 1);
    await suggestMessages(birthdayFriend, callLlm);
    expect(callLlm).toHaveBeenCalledTimes(1);

    vi.mocked(Date.now).mockReturnValue(start + SUGGESTION_TTL_MS);
    const again = await suggestMessages(birthdayFriend, callLlm);

    expect(again.source).toBe("llm");
    expect(callLlm).toHaveBeenCalledTimes(2);
  });

  it("does not store a fallback", async () => {
    const callLlm = vi.fn(async () => {
      throw new Error("down");
    });

    const first = await suggestMessages(birthdayFriend, callLlm);
    const second = await suggestMessages(birthdayFriend, callLlm);

    expect(first).toEqual({
      suggestions: fallbackSuggestions(birthdayFriend),
      source: "fallback",
    });
    expect(second.source).toBe("fallback");
    expect(callLlm).toHaveBeenCalledTimes(2);

    clearSuggestionCache();
    const shortReply = vi.fn(async () => ["only one line"]);
    await suggestMessages(birthdayFriend, shortReply);
    await suggestMessages(birthdayFriend, shortReply);
    expect(shortReply).toHaveBeenCalledTimes(2);
  });
});

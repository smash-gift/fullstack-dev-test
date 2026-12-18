import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearSuggestionCache } from "./cache";
import { LANGUAGE_IDS, OCCASION_IDS, RELATIONSHIP_IDS, type ParsedInput } from "./catalog";
import { fallbackSuggestions, MAX_MESSAGE_LENGTH } from "./fallback";
import { callGemini, LlmHttpError, parseModelText } from "./gemini";
import { InputError, suggestMessages, takeThree, type LlmClient } from "./suggest";

const birthdayFriend: ParsedInput = {
  occasion: "birthday",
  relationship: "friend",
  language: "pt",
};

beforeEach(() => {
  clearSuggestionCache();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.GEMINI_API_KEY;
});

describe("fallback path", () => {
  it("returns three fixed messages when the model times out", async () => {
    const result = await suggestMessages(birthdayFriend, () => new Promise(() => {}), 20);

    expect(result.source).toBe("fallback");
    expect(result.suggestions).toEqual(fallbackSuggestions(birthdayFriend));
    expect(result.suggestions).toHaveLength(3);
    for (const message of result.suggestions) {
      expect(message.length).toBeGreaterThan(0);
      expect(message.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
      expect(message).toContain("Aniversário");
      expect(message).toContain("Amigo(a)");
    }
  });

  it("returns the fixed messages on HTTP 429 and 5xx", async () => {
    for (const status of [429, 500, 503]) {
      const result = await suggestMessages(birthdayFriend, () => {
        throw new LlmHttpError(status);
      });
      expect(result).toEqual({
        suggestions: fallbackSuggestions(birthdayFriend),
        source: "fallback",
      });
    }
  });

  it("returns the fixed messages when the model does not yield three usable lines", async () => {
    const cases = [
      ["só uma"],
      ["uma", "duas"],
      ["ok", "ok também", "x".repeat(MAX_MESSAGE_LENGTH + 1)],
      ["  ", "válida", "outra válida"],
    ];

    for (const messages of cases) {
      const result = await suggestMessages(birthdayFriend, async () => messages);
      expect(result.source).toBe("fallback");
      expect(result.suggestions).toHaveLength(3);
    }
  });

  it("keeps the model text when three lines fit the limit", async () => {
    const messages = ["Primeira.", "Segunda.", "Terceira.", "Quarta fica de fora."];
    const result = await suggestMessages(birthdayFriend, async () => messages);

    expect(result).toEqual({
      suggestions: ["Primeira.", "Segunda.", "Terceira."],
      source: "llm",
    });
  });

  it("rejects an unknown occasion before calling the model", async () => {
    const callLlm = vi.fn();
    await expect(
      suggestMessages({ occasion: "halloween", relationship: "friend", language: "pt" }, callLlm),
    ).rejects.toBeInstanceOf(InputError);
    expect(callLlm).not.toHaveBeenCalled();
  });

  it("uses Portuguese when the call omits language", async () => {
    const callLlm = vi.fn<LlmClient>(async () => ["Uma.", "Duas.", "Três."]);

    const result = await suggestMessages({ occasion: "birthday", relationship: "friend" }, callLlm);

    expect(result).toEqual({
      suggestions: ["Uma.", "Duas.", "Três."],
      source: "llm",
    });
    expect(callLlm).toHaveBeenCalledTimes(1);
    const input = callLlm.mock.calls[0]?.[0];
    expect(input).toEqual({ occasion: "birthday", relationship: "friend", language: "pt" });
  });

  it("phrases fallback lines as card notes", () => {
    expect(
      fallbackSuggestions({ occasion: "birthday", relationship: "friend", language: "en" }),
    ).toEqual([
      "Happy Birthday, Friend. This gift is for you, with care.",
      "For you, Friend. Happy Birthday, and a gift for a moment that is yours.",
      "Friend, you matter. Happy Birthday, and this gift says so.",
    ]);
    expect(fallbackSuggestions(birthdayFriend)[0]).toBe(
      "Feliz Aniversário, Amigo(a). Este presente é para você, com carinho.",
    );
  });

  it("keeps every fallback line within the character limit", () => {
    for (const language of LANGUAGE_IDS) {
      for (const occasion of OCCASION_IDS) {
        for (const relationship of RELATIONSHIP_IDS) {
          const lines = fallbackSuggestions({ occasion, relationship, language });
          expect(lines).toHaveLength(3);
          for (const line of lines) {
            expect(line.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
            expect(line.length).toBeGreaterThan(0);
          }
        }
      }
    }
  });
});

describe("model text", () => {
  it("reads a JSON object or a fenced array", () => {
    expect(parseModelText('{"suggestions":["a","b","c"]}')).toEqual(["a", "b", "c"]);
    expect(parseModelText("```json\n[\"a\", \"b\"]\n```")).toEqual(["a", "b"]);
    expect(takeThree([" a ", "b", "c"])).toEqual(["a", "b", "c"]);
  });

  it("turns an HTTP 429 into an error the suggester can replace", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("rate limit", { status: 429 })),
    );

    await expect(callGemini(birthdayFriend, new AbortController().signal)).rejects.toMatchObject({
      status: 429,
    });
  });

  it("does not call Gemini without a key", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(callGemini(birthdayFriend, new AbortController().signal)).rejects.toThrow(
      "missing GEMINI_API_KEY",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

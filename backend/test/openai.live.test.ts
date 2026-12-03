import { describe, expect, it } from "vitest";
import { OpenAIProvider } from "../src/llm/openai.js";
import { MAX_SUGGESTION_LENGTH } from "../src/suggestions/schemas.js";

const apiKey = process.env.OPENAI_API_KEY;
const model = process.env.OPENAI_MODEL ?? "gpt-6-luna";

describe.skipIf(!apiKey)("OpenAIProvider (live)", () => {
  it("returns 2-3 short suggestions for Birthday + Friend", async () => {
    const provider = new OpenAIProvider(apiKey!, model);

    const suggestions = await provider.generateSuggestions(
      { occasion: "Birthday", relationship: "Friend" },
      AbortSignal.timeout(20_000),
    );

    expect(suggestions.length).toBeGreaterThanOrEqual(2);
    expect(suggestions.length).toBeLessThanOrEqual(3);
    for (const suggestion of suggestions) {
      expect(suggestion.length).toBeGreaterThan(0);
      expect(suggestion.length).toBeLessThanOrEqual(MAX_SUGGESTION_LENGTH);
    }
  });
});

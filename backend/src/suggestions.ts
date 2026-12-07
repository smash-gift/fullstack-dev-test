export type SuggestionSource = "llm" | "fallback";

export type SuggestionResult = {
  suggestions: string[];
  source: SuggestionSource;
};

export type SuggestionProvider = (
  occasion: string,
  relationship: string,
) => Promise<unknown>;

const fallbackSuggestions = [
  "Que este momento traga muita alegria e boas lembranças. Com carinho!",
  "Desejo a você um dia especial, cheio de afeto e motivos para sorrir.",
  "Espero que este presente leve um pouco do carinho que sinto por você.",
];

function validSuggestions(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    value.length <= 3 &&
    value.every(
      (item) =>
        typeof item === "string" &&
        item.trim().length > 0 &&
        item.trim().length <= 240,
    )
  );
}

export function createSuggestionService(provider: SuggestionProvider) {
  return async (
    occasion: string,
    relationship: string,
  ): Promise<SuggestionResult> => {
    try {
      const generated = await provider(occasion, relationship);
      if (!validSuggestions(generated)) {
        throw new Error("Invalid LLM response");
      }
      return {
        suggestions: generated.map((item) => item.trim()),
        source: "llm",
      };
    } catch {
      // The API response never includes provider details or the API key.
      console.warn("LLM unavailable; using fallback");
      return { suggestions: [...fallbackSuggestions], source: "fallback" };
    }
  };
}

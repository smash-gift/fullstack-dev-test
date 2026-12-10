import type { LlmProvider } from "../llm/llm-provider.js";
import { buildSuggestionsPrompt } from "./prompt.js";
import {
  llmSuggestionsSchema,
  type SuggestionsRequest,
  type SuggestionsResponse,
} from "./schemas.js";

export type SuggestionService = {
  suggest(request: SuggestionsRequest): Promise<SuggestionsResponse>;
};

export class InvalidLlmOutputError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "InvalidLlmOutputError";
  }
}

export function createSuggestionService({ llm }: { llm: LlmProvider }): SuggestionService {
  return {
    async suggest(request) {
      const result = await llm.generate(buildSuggestionsPrompt(request));

      if (result.kind === "refusal") {
        throw new InvalidLlmOutputError(`Model refused: ${result.refusal}`);
      }

      return { suggestions: parseSuggestions(result.text), source: "llm" };
    },
  };
}

function parseSuggestions(text: string): string[] {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new InvalidLlmOutputError("Model output is not valid JSON", { cause: error });
  }
  const parsed = llmSuggestionsSchema.safeParse(json);
  if (!parsed.success) {
    throw new InvalidLlmOutputError("Model output does not match the schema", {
      cause: parsed.error,
    });
  }
  return parsed.data.suggestions;
}

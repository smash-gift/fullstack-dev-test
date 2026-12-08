import type { Occasion, Relationship, SuggestionResult } from "../domain/suggestion.js";
import type { Clock } from "./ports/clock.js";
import type { LlmProvider } from "./ports/llm-provider.js";
import type { Logger } from "./ports/logger.js";
import type { RandomSource } from "./ports/random-source.js";
import type { SuggestionPool } from "./ports/suggestion-pool.js";

export interface GenerateSuggestionsDeps {
  llm: LlmProvider;
  pool: SuggestionPool;
  clock: Clock;
  random: RandomSource;
  logger: Logger;
  config: {
    /** Part of the pool key, with promptVersion (SPEC §9). */
    model: string;
    promptVersion: string;
    llmTimeoutMs: number;
    requestDeadlineMs: number;
    poolSize: number;
    poolTtlSeconds: number;
  };
}

export interface GenerateSuggestionsInput {
  /** Already validated against the shared request schema. */
  occasion: Occasion;
  relationship: Relationship;
  regenerate: boolean;
  requestId: string;
}

export interface GenerateSuggestionsOutput {
  result: SuggestionResult;
  /** Exposed as the X-Cache header. */
  cache: "HIT" | "MISS";
}

export type GenerateSuggestions = (
  input: GenerateSuggestionsInput,
) => Promise<GenerateSuggestionsOutput>;

export function createGenerateSuggestions(_deps: GenerateSuggestionsDeps): GenerateSuggestions {
  return async (_input) => {
    throw new Error("not implemented");
  };
}

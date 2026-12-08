import type { LlmFailure } from "../../domain/llm-failure.js";
import type { Result } from "../../domain/result.js";
import type { Occasion, Relationship } from "../../domain/suggestion.js";

export interface LlmProvider {
  generate(
    input: { occasion: Occasion; relationship: Relationship },
    opts: { signal: AbortSignal },
  ): Promise<Result<string[], LlmFailure>>;
}

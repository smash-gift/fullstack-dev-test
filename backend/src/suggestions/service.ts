import type { Logger } from "pino";
import type { LlmProvider } from "../llm/provider.js";
import { generateWithResilience, type ResilienceOptions } from "../llm/resilience.js";
import type { SuggestionCache } from "./cache.js";
import { fallbackSuggestions } from "./fallback.js";
import type { SuggestionRequest, SuggestionResponse } from "./schemas.js";

export interface SuggestionServiceDeps {
  provider: LlmProvider;
  cache: SuggestionCache;
  resilience: ResilienceOptions;
  logger: Logger;
}

export class SuggestionService {
  constructor(private readonly deps: SuggestionServiceDeps) {}

  async suggest(input: SuggestionRequest): Promise<SuggestionResponse> {
    const { provider, cache, resilience, logger } = this.deps;

    const cached = await cache.get(input);
    if (cached) return { suggestions: cached, source: "cache" };

    try {
      const suggestions = await generateWithResilience(provider, input, resilience);
      await cache.set(input, suggestions);
      return { suggestions, source: "llm" };
    } catch (error) {
      logger.error({ err: error, provider: provider.name }, "LLM failed, serving fallback suggestions");
      return { suggestions: fallbackSuggestions(input.occasion), source: "fallback" };
    }
  }
}

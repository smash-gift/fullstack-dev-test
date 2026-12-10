import { setTimeout as sleep } from "node:timers/promises";

import { LlmProviderError, type LlmProvider, type Prompt } from "../llm/llm-provider.js";
import { fallbackSuggestions } from "./fallback.js";
import { buildSuggestionsPrompt } from "./prompt.js";
import {
  llmSuggestionsSchema,
  type SuggestionsRequest,
  type SuggestionsResponse,
} from "./schemas.js";
import { SuggestionCache } from "./suggestion-cache.js";

export type SuggestionService = {
  suggest(request: SuggestionsRequest): Promise<SuggestionsResponse>;
};

export type ServiceLogger = {
  warn(details: object, message: string): void;
};

export type LlmCallPolicy = {
  /** Time allowed for one model call. */
  attemptTimeoutMs: number;
  /** Time allowed for all attempts together. */
  totalBudgetMs: number;
  /** Pause before the retry. */
  retryDelayMs: number;
};

export const DEFAULT_LLM_CALL_POLICY: LlmCallPolicy = {
  attemptTimeoutMs: 8_000,
  totalBudgetMs: 10_000,
  retryDelayMs: 250,
};

export class InvalidLlmOutputError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "InvalidLlmOutputError";
  }
}

type SuggestionServiceOptions = {
  llm: LlmProvider;
  logger: ServiceLogger;
  policy?: LlmCallPolicy;
  cache?: SuggestionCache;
};

/**
 * Asks the LLM for suggestions and never fails: any LLM problem (timeout, provider error,
 * refusal, invalid output) is logged and answered with curated fallback suggestions.
 * LLM answers are cached; fallback answers never are, so the LLM is asked again next time.
 */
export function createSuggestionService({
  llm,
  logger,
  policy = DEFAULT_LLM_CALL_POLICY,
  cache = new SuggestionCache(),
}: SuggestionServiceOptions): SuggestionService {
  async function attempt(prompt: Prompt, timeoutMs: number): Promise<string[]> {
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new LlmProviderError("timeout", `No answer within ${timeoutMs} ms`));
      }, timeoutMs);
    });

    try {
      const result = await Promise.race([
        llm.generate(prompt, { signal: controller.signal }),
        timeout,
      ]);
      if (result.kind === "refusal") {
        throw new InvalidLlmOutputError(`Model refused: ${result.refusal}`);
      }
      return parseSuggestions(result.text);
    } finally {
      clearTimeout(timer);
    }
  }

  /** At most two attempts: the retry happens only for a transient error with budget left. */
  async function generateWithRetry(prompt: Prompt): Promise<string[]> {
    const deadline = Date.now() + policy.totalBudgetMs;
    try {
      return await attempt(prompt, Math.min(policy.attemptTimeoutMs, policy.totalBudgetMs));
    } catch (error) {
      if (!isTransient(error) || deadline - Date.now() <= policy.retryDelayMs) throw error;
      logger.warn({ err: error }, "LLM call failed; retrying once");
      await sleep(policy.retryDelayMs);
      return attempt(prompt, Math.min(policy.attemptTimeoutMs, deadline - Date.now()));
    }
  }

  return {
    async suggest(request) {
      const { occasion, relationship } = request;
      const cached = cache.get(occasion, relationship);
      if (cached) return { suggestions: cached, source: "llm" };

      try {
        const suggestions = await generateWithRetry(buildSuggestionsPrompt(request));
        cache.set(occasion, relationship, suggestions);
        return { suggestions, source: "llm" };
      } catch (error) {
        logger.warn({ err: error, reason: failureReason(error) }, "LLM failed; serving fallback");
        return { suggestions: fallbackSuggestions(request.occasion), source: "fallback" };
      }
    },
  };
}

function isTransient(error: unknown): boolean {
  return error instanceof LlmProviderError && error.transient;
}

function failureReason(error: unknown): string {
  if (error instanceof LlmProviderError) return error.reason;
  if (error instanceof InvalidLlmOutputError) return "invalid_output";
  return "unknown";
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

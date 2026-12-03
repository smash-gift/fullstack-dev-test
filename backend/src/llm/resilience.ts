import { setTimeout as sleep } from "node:timers/promises";
import type { SuggestionRequest } from "../suggestions/schemas.js";
import { LlmError, type LlmProvider } from "./provider.js";

export interface ResilienceOptions {
  timeoutMs: number;
  maxRetries: number;
  totalBudgetMs: number;
  backoffMs?: number;
}

const MIN_ATTEMPT_MS = 1_000;

export async function generateWithResilience(
  provider: LlmProvider,
  input: SuggestionRequest,
  { timeoutMs, maxRetries, totalBudgetMs, backoffMs = 300 }: ResilienceOptions,
): Promise<string[]> {
  const deadline = Date.now() + totalBudgetMs;

  for (let attempt = 0; ; attempt++) {
    const attemptTimeout = Math.min(timeoutMs, deadline - Date.now());
    try {
      return await attemptWithTimeout(provider, input, attemptTimeout);
    } catch (error) {
      const llmError = toLlmError(error);
      const delay = backoffMs * 2 ** attempt;
      const remainingAfterBackoff = deadline - Date.now() - delay;
      const canRetry =
        llmError.retryable && attempt < maxRetries && remainingAfterBackoff >= Math.min(MIN_ATTEMPT_MS, timeoutMs);
      if (!canRetry) throw llmError;
      await sleep(delay);
    }
  }
}

async function attemptWithTimeout(provider: LlmProvider, input: SuggestionRequest, timeoutMs: number) {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;

  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new LlmError("timeout", `LLM did not answer within ${timeoutMs}ms`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([provider.generateSuggestions(input, controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function toLlmError(error: unknown): LlmError {
  return error instanceof LlmError ? error : new LlmError("unexpected", "Unexpected LLM error", { cause: error });
}

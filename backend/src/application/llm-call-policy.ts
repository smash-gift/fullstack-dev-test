import type { LlmFailure } from "../domain/llm-failure.js";
import type { Result } from "../domain/result.js";
import type { Clock } from "./ports/clock.js";
import type { LlmProvider } from "./ports/llm-provider.js";
import type { RandomSource } from "./ports/random-source.js";

const UNAVAILABLE_BACKOFF_MS = 300;
const BACKOFF_JITTER_MS = 50;
const MAX_RETRY_AFTER_MS = 1000;
const MIN_RETRY_BUDGET_MS = 1000;
const MIN_TIMEOUT_RETRY_BUDGET_MS = 3000;

type LlmResult = Result<string[], LlmFailure>;

export interface FailedAttempt {
  failure: LlmFailure;
  /** 1-based. */
  attempt: number;
  latencyMs: number;
}

export interface LlmCall {
  llm: LlmProvider;
  input: Parameters<LlmProvider["generate"]>[0];
  clock: Clock;
  random: RandomSource;
  /** Per attempt. */
  timeoutMs: number;
  /** Clock time at which the whole request must be answered. */
  deadlineAt: number;
  onFailure: (failed: FailedAttempt) => void;
}

export interface LlmCallOutcome {
  result: LlmResult;
  attempts: number;
  /** Of the last attempt. */
  latencyMs: number;
}

interface RetryPlan {
  delayMs: number;
  /** Time that must remain in the deadline when the second attempt starts. */
  minBudgetMs: number;
  /** Cap of the second attempt; the remaining deadline always applies. */
  timeoutMs: number;
}

/** Which failures are worth a second try, and how (SPEC §7.2, §7.3). */
function retryPlan(
  failure: LlmFailure,
  random: RandomSource,
  attemptTimeoutMs: number,
): RetryPlan | undefined {
  const fastFailure = (delayMs: number): RetryPlan => ({
    delayMs,
    minBudgetMs: MIN_RETRY_BUDGET_MS,
    timeoutMs: attemptTimeoutMs,
  });
  switch (failure.kind) {
    case "timeout":
      // Latency is bimodal: a fresh call beats waiting on a slow one.
      return { delayMs: 0, minBudgetMs: MIN_TIMEOUT_RETRY_BUDGET_MS, timeoutMs: Infinity };
    case "unavailable":
      return fastFailure(
        Math.round(UNAVAILABLE_BACKOFF_MS + (random.next() * 2 - 1) * BACKOFF_JITTER_MS),
      );
    case "rate_limited":
      return failure.retryAfterMs !== undefined && failure.retryAfterMs <= MAX_RETRY_AFTER_MS
        ? fastFailure(failure.retryAfterMs)
        : undefined;
    case "config":
    case "blocked":
    case "truncated":
    case "invalid_output":
      return undefined;
    default:
      return failure satisfies never;
  }
}

/** Enforces the timeout itself, so it holds even if the provider ignores the signal. */
async function attemptWithTimeout(call: LlmCall, timeoutMs: number): Promise<LlmResult> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<LlmResult>((resolve) => {
    timer = setTimeout(() => {
      // Resolve before aborting so the provider's reaction to the abort cannot win the race.
      resolve({ ok: false, error: { kind: "timeout" } });
      controller.abort();
    }, timeoutMs);
  });
  try {
    return await Promise.race([
      call.llm.generate(call.input, { signal: controller.signal }),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function callLlm(call: LlmCall): Promise<LlmCallOutcome> {
  const { clock, deadlineAt } = call;
  const remainingMs = () => deadlineAt - clock.now();

  const run = async (attempt: number, timeoutMs: number): Promise<LlmCallOutcome> => {
    const startedAt = clock.now();
    const result = await attemptWithTimeout(call, Math.min(timeoutMs, remainingMs()));
    const latencyMs = clock.now() - startedAt;
    if (!result.ok) call.onFailure({ failure: result.error, attempt, latencyMs });
    return { result, attempts: attempt, latencyMs };
  };

  if (remainingMs() <= 0) {
    const failure: LlmFailure = { kind: "timeout" };
    call.onFailure({ failure, attempt: 0, latencyMs: 0 });
    return { result: { ok: false, error: failure }, attempts: 0, latencyMs: 0 };
  }

  const first = await run(1, call.timeoutMs);
  if (first.result.ok) return first;

  const plan = retryPlan(first.result.error, call.random, call.timeoutMs);
  if (!plan || remainingMs() - plan.delayMs < plan.minBudgetMs) return first;

  if (plan.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, plan.delayMs));
  // The timer may have fired late.
  return remainingMs() < plan.minBudgetMs ? first : run(2, plan.timeoutMs);
}

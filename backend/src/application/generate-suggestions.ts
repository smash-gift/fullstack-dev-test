import { getFallback } from "../domain/fallback.js";
import type { LlmFailure } from "../domain/llm-failure.js";
import { filterMessages } from "../domain/message-rules.js";
import type { Message, Occasion, Relationship, SuggestionResult } from "../domain/suggestion.js";
import { callLlm, type FailedAttempt } from "./llm-call-policy.js";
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

const MIN_MESSAGES = 2;
const MAX_MESSAGES = 3;
/** A stalled pool must not eat the request deadline; it counts as a pool error. */
const POOL_TIMEOUT_MS = 500;

const normalizeKeyPart = (value: string) =>
  value.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

function logLevelFor(failure: LlmFailure): "warn" | "error" {
  switch (failure.kind) {
    case "config":
      return "error";
    case "timeout":
    case "rate_limited":
    case "unavailable":
    case "blocked":
    case "truncated":
    case "invalid_output":
      return "warn";
    default:
      return failure satisfies never;
  }
}

function providerStatus(failure: LlmFailure): number | undefined {
  if (failure.kind === "rate_limited") return 429;
  return "status" in failure ? failure.status : undefined;
}

async function withTimeout<T>(operation: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("pool operation timed out")), timeoutMs);
  });
  try {
    return await Promise.race([operation, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export function createGenerateSuggestions(deps: GenerateSuggestionsDeps): GenerateSuggestions {
  const { llm, pool, clock, random, logger, config } = deps;

  return async ({ occasion, relationship, requestId }) => {
    const deadlineAt = clock.now() + config.requestDeadlineMs;
    const key = [
      "pool",
      config.model,
      config.promptVersion,
      normalizeKeyPart(occasion),
      normalizeKeyPart(relationship),
    ].join(":");

    /**
     * Pool errors never fail the request: they are logged and yield `undefined`. A read counts
     * against the request deadline; a write runs after the answer, so it gets the full budget.
     */
    const usePool = async <T>(
      operation: "read" | "write",
      run: () => Promise<T>,
    ): Promise<T | undefined> => {
      const timeoutMs =
        operation === "write"
          ? POOL_TIMEOUT_MS
          : Math.max(0, Math.min(POOL_TIMEOUT_MS, deadlineAt - clock.now()));
      try {
        return await withTimeout(run(), timeoutMs);
      } catch (err) {
        logger.warn({ msg: "pool error", operation, requestId, err });
        return undefined;
      }
    };

    const logFailure = ({ failure, attempt, latencyMs }: FailedAttempt) => {
      logger[logLevelFor(failure)]({
        msg: "llm failure",
        requestId,
        promptVersion: config.promptVersion,
        kind: failure.kind,
        status: providerStatus(failure),
        latencyMs,
        attempts: attempt,
      });
    };

    const fallback = (): GenerateSuggestionsOutput => ({
      result: { source: "fallback", ...getFallback(occasion, random) },
      cache: "MISS",
    });

    const pooled = await usePool("read", async (): Promise<Message[] | undefined> => {
      if ((await pool.size(key)) < config.poolSize) return undefined;
      return pool.sample(key, MAX_MESSAGES);
    });
    // The key may expire between size and sample, leaving too few members to serve.
    if (pooled && pooled.length >= MIN_MESSAGES) {
      logger.info({ msg: "pool hit", requestId });
      return { result: { source: "llm", suggestions: pooled }, cache: "HIT" };
    }
    logger.info({ msg: "pool miss", requestId });

    const { result, attempts, latencyMs } = await callLlm({
      llm,
      input: { occasion, relationship },
      clock,
      random,
      timeoutMs: config.llmTimeoutMs,
      deadlineAt,
      onFailure: logFailure,
    });
    if (!result.ok) return fallback();

    const suggestions = filterMessages(result.value).slice(0, MAX_MESSAGES);
    if (suggestions.length < MIN_MESSAGES) {
      logFailure({ failure: { kind: "invalid_output" }, attempt: attempts, latencyMs });
      return fallback();
    }

    // Not awaited: storing never delays the answer, and usePool never rejects.
    void usePool("write", () => pool.add(key, suggestions, config.poolTtlSeconds));
    return { result: { source: "llm", suggestions }, cache: "MISS" };
  };
}

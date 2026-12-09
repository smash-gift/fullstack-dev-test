import { createHash } from 'node:crypto';
import {
  LlmError,
  LlmInvalidOutputError,
  LlmTimeoutError,
  RateLimitedError,
} from '../domain/errors.js';
import { fallbackMessages } from '../domain/fallback-catalog.js';
import { GiftRequest, type GiftRequestInput } from '../domain/gift-request.js';
import { checkSuggestions } from '../domain/suggestion-guardrails.js';
import type {
  Clock,
  GeneratedMessages,
  LogFields,
  Logger,
  MessageGenerator,
  RateLimiter,
  Sleep,
  SuggestionCache,
  TokenUsage,
} from './ports.js';
import { runWithRetry } from './retry-policy.js';

const BASE_DELAY_MS = 250;
const MAX_DELAY_MS = 2_000;

interface Pricing {
  inputPerMillion: number;
  outputPerMillion: number;
}

export interface SuggestMessagesConfig {
  attemptTimeoutMs: number;
  totalBudgetMs: number;
  maxAttempts: number;
  cacheTtlSeconds: number;
  pricing?: Pricing;
}

interface SuggestMessagesDeps {
  generator: MessageGenerator;
  cache: SuggestionCache;
  rateLimiter: RateLimiter;
  logger: Logger;
  clock: Clock;
  sleep: Sleep;
  config: SuggestMessagesConfig;
}

interface SuggestMessagesCommand {
  input: GiftRequestInput;
  uid: string;
  requestId: string;
}

type Source = 'llm' | 'cache' | 'fallback';

interface SuggestMessagesResult {
  requestId: string;
  source: Source;
  suggestions: { id: string; text: string }[];
}

interface Outcome {
  source: Source;
  texts: readonly string[];
  attempts?: number;
  generated?: GeneratedMessages;
  failure?: LlmError;
}

export class SuggestMessages {
  constructor(private readonly deps: SuggestMessagesDeps) {}

  async execute({
    input,
    uid,
    requestId,
  }: SuggestMessagesCommand): Promise<SuggestMessagesResult> {
    const { clock, config } = this.deps;
    const startedAt = clock.now();
    const request = GiftRequest.create(input);
    const uidHash = createHash('sha256').update(uid).digest('hex');

    const decision = await this.deps.rateLimiter.consume(uidHash);
    if (!decision.allowed) {
      throw new RateLimitedError(decision.retryAfterSeconds);
    }

    const outcome = await this.suggest(
      request,
      startedAt + config.totalBudgetMs,
    );
    this.log(outcome, {
      requestId,
      uidHash,
      latencyMs: clock.now() - startedAt,
    });
    return {
      requestId,
      source: outcome.source,
      suggestions: outcome.texts.map((text, index) => ({
        id: `s${index + 1}`,
        text,
      })),
    };
  }

  private async suggest(
    request: GiftRequest,
    deadline: number,
  ): Promise<Outcome> {
    const { generator, cache, clock, sleep, config } = this.deps;
    const key = request.cacheKey(generator.promptVersion);
    if (!request.hasExclusions) {
      const cached = await cache.get(key);
      if (cached) return { source: 'cache', texts: cached };
    }

    // Filled by each attempt, so the log has them even when all attempts fail.
    const trace: Pick<Outcome, 'attempts' | 'generated'> = {};
    try {
      const texts = await runWithRetry(
        async (attempt) => {
          trace.attempts = attempt;
          const timeoutMs = Math.min(
            config.attemptTimeoutMs,
            deadline - clock.now(),
          );
          // No time left: a call that would be aborted at once is not started.
          if (timeoutMs <= 0) throw new LlmTimeoutError();
          trace.generated = await generator.generate(request, {
            signal: AbortSignal.timeout(Math.ceil(timeoutMs)),
          });
          const check = checkSuggestions(trace.generated.texts, request);
          if (!check.ok) throw new LlmInvalidOutputError(check.reason);
          return trace.generated.texts;
        },
        {
          maxAttempts: config.maxAttempts,
          deadline,
          baseDelayMs: BASE_DELAY_MS,
          maxDelayMs: MAX_DELAY_MS,
          clock,
          sleep,
        },
      );
      if (!request.hasExclusions) {
        await cache.set(key, texts, config.cacheTtlSeconds);
      }
      return { source: 'llm', texts, ...trace };
    } catch (error) {
      if (!(error instanceof LlmError)) throw error;
      return {
        source: 'fallback',
        texts: fallbackMessages(request),
        failure: error,
        ...trace,
      };
    }
  }

  private log(outcome: Outcome, fields: LogFields): void {
    const { generator, logger, config } = this.deps;
    const { failure, generated } = outcome;
    const level = !failure
      ? 'info'
      : failure.kind === 'configuration'
        ? 'error'
        : 'warn';
    logger[level]('suggestions', {
      ...fields,
      source: outcome.source,
      attempts: outcome.attempts ?? 0,
      model: generated?.model,
      promptVersion: generator.promptVersion,
      inputTokens: generated?.usage?.inputTokens,
      outputTokens: generated?.usage?.outputTokens,
      estimatedCostUsd: estimateCost(generated?.usage, config.pricing),
      failureKind: failure?.kind,
      failure: failure?.message,
    });
  }
}

function estimateCost(
  usage: TokenUsage | undefined,
  pricing: Pricing | undefined,
): number | undefined {
  if (!usage || !pricing) return undefined;
  return (
    (usage.inputTokens * pricing.inputPerMillion +
      usage.outputTokens * pricing.outputPerMillion) /
    1_000_000
  );
}

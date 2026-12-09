import { createHash } from 'node:crypto';
import { RateLimitedError } from '../../rate-limit/domain/rate-limited.error.js';
import { fallbackMessages } from '../domain/fallback-catalog.js';
import { GiftRequest } from '../domain/gift-request.js';
import {
  LlmError,
  LlmInvalidOutputError,
  LlmTimeoutError,
} from '../domain/llm.errors.js';
import { checkSuggestions } from '../domain/suggestion-guardrails.js';
import { runWithRetry } from './retry-policy.js';
import type {
  Outcome,
  SuggestMessagesCommand,
  SuggestMessagesDeps,
  SuggestMessagesResult,
} from './suggest-messages.types.js';
import { logOutcome } from './suggestion-log.js';

const BASE_DELAY_MS = 250;
const MAX_DELAY_MS = 2_000;

// Filled by each attempt, so the log has them even when all attempts fail.
type Trace = Pick<Outcome, 'attempts' | 'generated'>;

export class SuggestMessages {
  constructor(private readonly deps: SuggestMessagesDeps) {}

  async execute({
    input,
    uid,
    requestId,
  }: SuggestMessagesCommand): Promise<SuggestMessagesResult> {
    const { clock, config, generator, logger } = this.deps;
    const startedAt = clock.now();
    const request = GiftRequest.create(input);
    const uidHash = createHash('sha256').update(uid).digest('hex');

    await this.enforceRateLimit(uidHash);
    const outcome = await this.suggest(
      request,
      startedAt + config.totalBudgetMs,
      requestId,
    );

    logOutcome(logger, outcome, {
      requestId,
      uidHash,
      latencyMs: clock.now() - startedAt,
      promptVersion: generator.promptVersion,
      pricing: config.pricing,
    });
    return toResult(requestId, outcome);
  }

  private async enforceRateLimit(uidHash: string): Promise<void> {
    const decision = await this.deps.rateLimiter.consume(uidHash);
    if (!decision.allowed) {
      throw new RateLimitedError(decision.retryAfterSeconds);
    }
  }

  private async suggest(
    request: GiftRequest,
    deadline: number,
    requestId: string,
  ): Promise<Outcome> {
    const { cache, config, generator } = this.deps;
    const key = request.cacheKey(generator.promptVersion);
    // Exclusions ask for new messages, so they neither read nor fill the cache.
    const cached = request.hasExclusions
      ? undefined
      : await this.tryCache('read', requestId, () => cache.get(key));
    if (cached) return { source: 'cache', texts: cached };

    const trace: Trace = {};
    try {
      const texts = await this.generate(request, deadline, trace);
      if (!request.hasExclusions) {
        await this.tryCache('write', requestId, () =>
          cache.set(key, texts, config.cacheTtlSeconds),
        );
      }
      return { source: 'llm', texts, ...trace };
    } catch (error) {
      if (!(error instanceof LlmError)) throw error;
      const texts = fallbackMessages(request);
      return { source: 'fallback', texts, failure: error, ...trace };
    }
  }

  // The cache only saves calls: when it fails, the request goes on without it,
  // and a paid answer is never thrown away for a failed write.
  private async tryCache<T>(
    operation: 'read' | 'write',
    requestId: string,
    call: () => Promise<T>,
  ): Promise<T | undefined> {
    try {
      return await call();
    } catch (error) {
      this.deps.logger.warn('suggestion cache failed', {
        requestId,
        operation,
        error: String(error),
      });
      return undefined;
    }
  }

  private generate(
    request: GiftRequest,
    deadline: number,
    trace: Trace,
  ): Promise<string[]> {
    const { clock, config, sleep } = this.deps;
    return runWithRetry(
      (attempt) => {
        trace.attempts = attempt;
        return this.attempt(request, deadline, trace);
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
  }

  private async attempt(
    request: GiftRequest,
    deadline: number,
    trace: Trace,
  ): Promise<string[]> {
    const { clock, config, generator } = this.deps;
    const timeoutMs = Math.min(config.attemptTimeoutMs, deadline - clock.now());
    // No time left: a call that would be aborted at once is not started.
    if (timeoutMs <= 0) throw new LlmTimeoutError();

    trace.generated = await generator.generate(request, {
      signal: AbortSignal.timeout(Math.ceil(timeoutMs)),
    });
    const check = checkSuggestions(trace.generated.texts, request);
    if (!check.ok) throw new LlmInvalidOutputError(check.reason);
    return trace.generated.texts;
  }
}

function toResult(requestId: string, outcome: Outcome): SuggestMessagesResult {
  return {
    requestId,
    source: outcome.source,
    suggestions: outcome.texts.map((text, index) => ({
      id: `s${index + 1}`,
      text,
    })),
  };
}

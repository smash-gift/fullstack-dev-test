import { describe, expect, test } from 'vitest';
import { ValidationError } from '../../../shared/errors/validation.error.js';
import type { LogFields } from '../../../shared/logging/logger.port.js';
import type { Clock } from '../../../shared/time/time.port.js';
import type { RateLimitDecision } from '../../rate-limit/application/ports/rate-limiter.port.js';
import { RateLimitedError } from '../../rate-limit/domain/rate-limited.error.js';
import { fallbackMessages } from '../domain/fallback-catalog.js';
import { GiftRequest } from '../domain/gift-request.js';
import type { GiftRequestInput } from '../domain/gift-request.types.js';
import {
  LlmConfigurationError,
  LlmRateLimitedError,
  LlmTimeoutError,
  LlmUnavailableError,
} from '../domain/llm.errors.js';
import type {
  GeneratedMessages,
  MessageGenerator,
} from './ports/message-generator.port.js';
import type { SuggestMessagesConfig } from './suggest-messages.types.js';
import { SuggestMessages } from './suggest-messages.use-case.js';

const UID = 'anonymous-uid-123';
const REQUEST_ID = '6f1c3c1e-2b1a-4c3d-9e8f-1a2b3c4d5e6f';
const TEXTS = [
  'Happy birthday! You make every day brighter.',
  'Cheers to another year of great adventures together.',
  'Wishing you the best birthday yet, my friend.',
];
const CACHED = [
  'Happy birthday to my favorite person!',
  'Another trip around the sun, well done!',
];
const ANSWER: GeneratedMessages = {
  texts: TEXTS,
  model: 'gpt-test',
  usage: { inputTokens: 1_000, outputTokens: 200 },
};

const input = (
  overrides: Partial<GiftRequestInput> = {},
): GiftRequestInput => ({
  occasion: 'birthday',
  relationship: 'female_friend',
  tone: 'heartfelt',
  exclude: [],
  ...overrides,
});
const KEY = GiftRequest.create(input()).cacheKey('v1');

const withIds = (texts: readonly string[]) =>
  texts.map((text, index) => ({ id: `s${index + 1}`, text }));

type Generate = MessageGenerator['generate'];

// Answers each call with the next step, repeating the last one.
const answers =
  (...steps: (GeneratedMessages | Error)[]): Generate =>
  () => {
    const step = (steps.length > 1 ? steps.shift() : steps[0]) ?? ANSWER;
    return step instanceof Error ? Promise.reject(step) : Promise.resolve(step);
  };

// Never answers: it waits for the attempt's signal, as the real client does.
const hangs: Generate = (_request, { signal }) =>
  new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new LlmTimeoutError()));
  });

interface Setup {
  generate?: Generate;
  rateLimit?: RateLimitDecision;
  clock?: Clock;
  config?: Partial<SuggestMessagesConfig>;
  cacheFails?: 'read' | 'write';
}

function setup({
  generate = answers(ANSWER),
  rateLimit = { allowed: true },
  clock = { now: () => Date.now() },
  config,
  cacheFails,
}: Setup = {}) {
  const cache = new Map<string, string[]>();
  const subjects: string[] = [];
  const signals: AbortSignal[] = [];
  const logs: { level: string; fields?: LogFields }[] = [];
  const logTo = (level: string) => (_message: string, fields?: LogFields) => {
    logs.push({ level, fields });
  };

  const suggest = new SuggestMessages({
    generator: {
      promptVersion: 'v1',
      generate: (request, options) => {
        signals.push(options.signal);
        return generate(request, options);
      },
    },
    cache: {
      get: (key) =>
        cacheFails === 'read'
          ? Promise.reject(new Error('firestore is down'))
          : Promise.resolve(cache.get(key)),
      set: (key, texts) => {
        if (cacheFails === 'write') {
          return Promise.reject(new Error('firestore is down'));
        }
        cache.set(key, [...texts]);
        return Promise.resolve();
      },
    },
    rateLimiter: {
      consume: (subject) => {
        subjects.push(subject);
        return Promise.resolve(rateLimit);
      },
    },
    logger: { info: logTo('info'), warn: logTo('warn'), error: logTo('error') },
    clock,
    sleep: () => Promise.resolve(),
    config: {
      attemptTimeoutMs: 1_000,
      totalBudgetMs: 5_000,
      maxAttempts: 2,
      cacheTtlSeconds: 3_600,
      ...config,
    },
  });
  const run = (overrides?: Partial<GiftRequestInput>) =>
    suggest.execute({
      input: input(overrides),
      uid: UID,
      requestId: REQUEST_ID,
    });

  return { run, cache, subjects, signals, logs };
}

describe('SuggestMessages', () => {
  test('answers from the LLM, caches the answer and logs the request', async () => {
    const { run, cache, subjects, logs } = setup({
      config: { pricing: { inputPerMillion: 0.25, outputPerMillion: 2 } },
    });

    await expect(run()).resolves.toEqual({
      requestId: REQUEST_ID,
      source: 'llm',
      suggestions: withIds(TEXTS),
    });
    expect(cache.get(KEY)).toEqual(TEXTS);
    expect(logs).toMatchObject([
      {
        level: 'info',
        fields: {
          requestId: REQUEST_ID,
          source: 'llm',
          attempts: 1,
          model: 'gpt-test',
          promptVersion: 'v1',
          inputTokens: 1_000,
          outputTokens: 200,
          estimatedCostUsd: 0.00065,
        },
      },
    ]);
    // The rate limit and the log get the same hash, never the raw uid.
    expect(subjects).toEqual([logs[0]?.fields?.uidHash]);
    expect(JSON.stringify([subjects, logs])).not.toContain(UID);
  });

  test('answers a normalized repeat from the cache without calling the LLM', async () => {
    const { run, cache, signals, logs } = setup();
    cache.set(KEY, CACHED);

    await expect(run({ occasion: '  BIRTHDAY ' })).resolves.toEqual({
      requestId: REQUEST_ID,
      source: 'cache',
      suggestions: withIds(CACHED),
    });
    expect(signals).toHaveLength(0);
    expect(logs).toMatchObject([
      { level: 'info', fields: { source: 'cache' } },
    ]);
  });

  test.each(['read', 'write'] as const)(
    'answers from the LLM and logs a warning when the cache cannot %s',
    async (cacheFails) => {
      const { run, signals, logs } = setup({ cacheFails });

      await expect(run()).resolves.toMatchObject({
        source: 'llm',
        suggestions: withIds(TEXTS),
      });
      expect(signals).toHaveLength(1);
      expect(logs).toContainEqual({
        level: 'warn',
        fields: {
          requestId: REQUEST_ID,
          operation: cacheFails,
          error: 'Error: firestore is down',
        },
      });
    },
  );

  test('a request with exclude neither reads nor writes the cache', async () => {
    const { run, cache, signals } = setup();
    cache.set(KEY, CACHED);

    await expect(
      run({ exclude: ['An old message from the screen.'] }),
    ).resolves.toMatchObject({ source: 'llm', suggestions: withIds(TEXTS) });
    expect(signals).toHaveLength(1);
    expect(cache.get(KEY)).toEqual(CACHED);
  });

  test.each([
    ['timeout', answers(new LlmTimeoutError()), 'warn'],
    ['rate_limited', answers(new LlmRateLimitedError()), 'warn'],
    ['unavailable', answers(new LlmUnavailableError()), 'warn'],
    ['configuration', answers(new LlmConfigurationError()), 'error'],
    [
      'invalid_output',
      answers({ ...ANSWER, texts: ['Only one message came back.'] }),
      'warn',
    ],
  ])(
    'falls back on a %s failure and does not cache it',
    async (failureKind, generate, level) => {
      const { run, cache, logs } = setup({ generate });

      await expect(run()).resolves.toEqual({
        requestId: REQUEST_ID,
        source: 'fallback',
        suggestions: withIds(fallbackMessages(GiftRequest.create(input()))),
      });
      expect(cache.size).toBe(0);
      expect(logs).toMatchObject([
        { level, fields: { source: 'fallback', failureKind } },
      ]);
    },
  );

  test('retries a transient failure', async () => {
    const { run, signals, logs } = setup({
      generate: answers(new LlmUnavailableError(), ANSWER),
    });

    await expect(run()).resolves.toMatchObject({ source: 'llm' });
    expect(signals).toHaveLength(2);
    // No prices configured: tokens are logged, the cost is not.
    expect(logs[0]?.fields).toMatchObject({
      attempts: 2,
      inputTokens: 1_000,
      estimatedCostUsd: undefined,
    });
  });

  test('aborts an attempt that passes its timeout', async () => {
    const { run, logs } = setup({
      generate: hangs,
      config: { attemptTimeoutMs: 20, maxAttempts: 1 },
    });

    await expect(run()).resolves.toMatchObject({ source: 'fallback' });
    expect(logs[0]?.fields).toMatchObject({ failureKind: 'timeout' });
  });

  test('the total budget cuts an attempt short and leaves no time to retry', async () => {
    const { run, signals } = setup({
      generate: hangs,
      config: { attemptTimeoutMs: 4_000, totalBudgetMs: 30, maxAttempts: 3 },
    });
    const startedAt = Date.now();

    await expect(run()).resolves.toMatchObject({ source: 'fallback' });
    expect(Date.now() - startedAt).toBeLessThan(1_000);
    expect(signals).toHaveLength(1);
  });

  test('falls back without calling the LLM when the budget is gone before the first attempt', async () => {
    let now = 0;
    const { run, signals, logs } = setup({
      // Each read moves 100 ms, as if the rate limit and the cache were slow.
      clock: { now: () => (now += 100) },
      config: { totalBudgetMs: 50 },
    });

    await expect(run()).resolves.toMatchObject({ source: 'fallback' });
    expect(signals).toHaveLength(0);
    expect(logs[0]?.fields).toMatchObject({ failureKind: 'timeout' });
  });

  test('refuses over the rate limit before calling the LLM', async () => {
    const { run, signals } = setup({
      rateLimit: { allowed: false, retryAfterSeconds: 42 },
    });

    const refusal = run();
    await expect(refusal).rejects.toThrow(RateLimitedError);
    await expect(refusal).rejects.toMatchObject({ retryAfterSeconds: 42 });
    expect(signals).toHaveLength(0);
  });

  test('rejects invalid input before using the rate limit', async () => {
    const { run, subjects } = setup();

    await expect(run({ occasion: '!' })).rejects.toThrow(ValidationError);
    expect(subjects).toHaveLength(0);
  });

  test('lets an unexpected error through instead of falling back', async () => {
    const bug = new TypeError('a bug');
    const { run } = setup({ generate: answers(bug) });

    await expect(run()).rejects.toBe(bug);
  });
});

import { expect, test } from 'vitest';
import type {
  HttpHandler,
  HttpRequest,
  HttpResponse,
} from './http/http.types.js';
import { FakeGenerator } from './infra/fake/fake-generator.js';
import { InMemorySuggestionCache } from './infra/memory/in-memory-suggestion-cache.js';
import { createSuggestionsModule } from './suggestions.module.js';

const silent = { info: () => {}, warn: () => {}, error: () => {} };
const clock = { now: () => Date.now() };

const request: HttpRequest = {
  method: 'POST',
  body: { occasion: 'birthday', relationship: 'female_friend' },
  get: (name) => (name === 'authorization' ? 'Bearer token' : undefined),
};

async function statusOf(handler: HttpHandler) {
  let status = 0;
  const response: HttpResponse = {
    status: (code) => {
      status = code;
      return response;
    },
    set: () => response,
    json: () => {},
  };
  await handler(request, response);
  return status;
}

test('builds the services on the first request, again after a failure, then reuses them', async () => {
  let builds = 0;
  const { handler } = createSuggestionsModule(silent, () => {
    builds += 1;
    if (builds === 1) throw new Error('Invalid param LLM_PROVIDER');
    return {
      generator: new FakeGenerator('ok'),
      cache: new InMemorySuggestionCache(clock),
      rateLimiter: { consume: () => Promise.resolve({ allowed: true }) },
      tokenVerifier: { verify: () => Promise.resolve('anonymous-uid') },
      logger: silent,
      clock,
      sleep: () => Promise.resolve(),
      config: {
        attemptTimeoutMs: 1_000,
        totalBudgetMs: 2_000,
        maxAttempts: 2,
        cacheTtlSeconds: 60,
      },
    };
  });

  expect(builds).toBe(0);
  expect(await statusOf(handler)).toBe(500);
  expect(await statusOf(handler)).toBe(200);
  expect(await statusOf(handler)).toBe(200);
  expect(builds).toBe(2);
});

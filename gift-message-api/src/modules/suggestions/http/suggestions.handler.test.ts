import { describe, expect, test } from 'vitest';
import type { LogFields } from '../../../shared/logging/logger.port.js';
import { UnauthenticatedError } from '../../auth/domain/unauthenticated.error.js';
import type { RateLimitDecision } from '../../rate-limit/application/ports/rate-limiter.port.js';
import type { SuggestionCache } from '../application/ports/suggestion-cache.port.js';
import { SuggestMessages } from '../application/suggest-messages.use-case.js';
import { FakeGenerator } from '../infra/fake/fake-generator.js';
import type { FakeMode } from '../infra/fake/fake-generator.types.js';
import { InMemorySuggestionCache } from '../infra/memory/in-memory-suggestion-cache.js';
import { apiErrorSchema, suggestionResponseSchema } from './contract.js';
import type { HttpRequest, HttpResponse } from './http.types.js';
import { createSuggestionsHandler } from './suggestions.handler.js';

const TOKEN = 'valid-token';
const AUTH = { authorization: `Bearer ${TOKEN}` };
const REQUEST_ID = '6f1c3c1e-2b1a-4c3d-9e8f-1a2b3c4d5e6f';
const BODY = { occasion: 'birthday', relationship: 'female_friend' };

interface Call {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
}

class FakeResponse implements HttpResponse {
  statusCode = 0;
  headers: Record<string, string> = {};
  body: unknown;

  status(code: number) {
    this.statusCode = code;
    return this;
  }

  set(field: string, value: string) {
    this.headers[field.toLowerCase()] = value;
    return this;
  }

  json(body: unknown) {
    this.body = body;
  }
}

interface Setup {
  mode?: FakeMode;
  rateLimit?: RateLimitDecision;
  cacheError?: unknown;
  buildError?: Error;
}

function setup({
  mode = 'ok',
  rateLimit = { allowed: true },
  cacheError,
  buildError,
}: Setup) {
  const clock = { now: () => Date.now() };
  const failingCache: SuggestionCache = {
    get: () => {
      throw cacheError;
    },
    set: () => Promise.resolve(),
  };
  const logs: { level: string; fields?: LogFields }[] = [];
  const logTo = (level: string) => (_message: string, fields?: LogFields) => {
    logs.push({ level, fields });
  };
  const logger = {
    info: logTo('info'),
    warn: logTo('warn'),
    error: logTo('error'),
  };

  const suggestMessages = new SuggestMessages({
    generator: new FakeGenerator(mode),
    cache:
      cacheError === undefined
        ? new InMemorySuggestionCache(clock)
        : failingCache,
    rateLimiter: { consume: () => Promise.resolve(rateLimit) },
    logger,
    clock,
    sleep: () => Promise.resolve(),
    config: {
      attemptTimeoutMs: 1_000,
      totalBudgetMs: 2_000,
      maxAttempts: 2,
      cacheTtlSeconds: 60,
    },
  });
  const tokenVerifier = {
    verify: (token: string) =>
      token === TOKEN
        ? Promise.resolve('anonymous-uid')
        : Promise.reject(new UnauthenticatedError()),
  };

  const handle = createSuggestionsHandler({
    logger,
    services: () => {
      if (buildError) throw buildError;
      return { suggestMessages, tokenVerifier };
    },
  });

  const send = async ({
    method = 'POST',
    headers = AUTH,
    body = BODY,
  }: Call = {}) => {
    const request: HttpRequest = {
      method,
      body,
      get: (name) => headers[name.toLowerCase()],
    };
    const response = new FakeResponse();
    await handle(request, response);
    return response;
  };

  return { send, logs };
}

function expectError(response: FakeResponse, status: number, code: string) {
  expect(response.statusCode).toBe(status);
  const body = apiErrorSchema.parse(response.body);
  expect(body.error.code).toBe(code);
  expect(body.requestId).toBe(response.headers['x-request-id']);
}

describe('suggestions handler', () => {
  test('answers 200 with LLM suggestions under a new request id', async () => {
    const response = await setup({}).send();

    expect(response.statusCode).toBe(200);
    const body = suggestionResponseSchema.parse(response.body);
    expect(body.source).toBe('llm');
    expect(body.suggestions).toHaveLength(3);
    expect(response.headers['x-request-id']).toBe(body.requestId);
  });

  test('echoes a valid x-request-id and replaces an invalid one', async () => {
    const { send } = setup({});

    const echoed = await send({
      headers: { ...AUTH, 'x-request-id': REQUEST_ID },
    });
    const replaced = await send({
      headers: { ...AUTH, 'x-request-id': 'not-a-uuid' },
    });

    expect(echoed.headers['x-request-id']).toBe(REQUEST_ID);
    expect(echoed.body).toMatchObject({ requestId: REQUEST_ID });
    const newId = suggestionResponseSchema.parse(replaced.body).requestId;
    expect(newId).not.toBe('not-a-uuid');
    expect(replaced.headers['x-request-id']).toBe(newId);
  });

  test('answers 200 from the cache on the same request', async () => {
    const { send } = setup({});

    const first = suggestionResponseSchema.parse((await send()).body);
    const second = await send();

    expect(second.statusCode).toBe(200);
    expect(second.body).toMatchObject({
      source: 'cache',
      suggestions: first.suggestions,
    });
  });

  test('answers 200 with fallback messages when the LLM fails', async () => {
    const response = await setup({ mode: 'server_error' }).send();

    expect(response.statusCode).toBe(200);
    expect(suggestionResponseSchema.parse(response.body).source).toBe(
      'fallback',
    );
  });

  test.each([
    ['a body that breaks the contract', { occasion: 'birthday' }],
    ['a label the domain rejects', { ...BODY, occasion: 'B1rthday' }],
    ['a body that is not JSON', 'occasion=birthday'],
  ])('answers 400 INVALID_INPUT to %s', async (_case, body) => {
    const response = await setup({}).send({ body });

    expectError(response, 400, 'INVALID_INPUT');
  });

  test.each([
    ['no Authorization header', {}],
    ['a token that does not verify', { authorization: 'Bearer forged' }],
    ['a scheme other than Bearer', { authorization: `Basic ${TOKEN}` }],
  ])('answers 401 UNAUTHENTICATED to %s', async (_case, headers) => {
    const response = await setup({}).send({ headers });

    expectError(response, 401, 'UNAUTHENTICATED');
  });

  test('answers 429 RATE_LIMITED with Retry-After', async () => {
    const response = await setup({
      rateLimit: { allowed: false, retryAfterSeconds: 42 },
    }).send();

    expectError(response, 429, 'RATE_LIMITED');
    expect(response.headers['retry-after']).toBe('42');
  });

  test.each([
    ['an adapter fails', { cacheError: new Error('firestore is down') }],
    ['an adapter throws a non-Error', { cacheError: 'firestore is down' }],
    [
      'the services cannot be built',
      { buildError: new Error('firestore is down') },
    ],
  ])(
    'answers 500 with a generic message and logs the cause when %s',
    async (_case, failure: Setup) => {
      const { send, logs } = setup(failure);

      const response = await send({
        headers: { ...AUTH, 'x-request-id': REQUEST_ID },
      });

      expectError(response, 500, 'INTERNAL_ERROR');
      expect(JSON.stringify(response.body)).not.toContain('firestore is down');
      expect(logs).toContainEqual({
        level: 'error',
        fields: expect.objectContaining({
          requestId: REQUEST_ID,
          error: expect.stringContaining('firestore is down') as unknown,
        }) as unknown,
      });
    },
  );

  test('answers 405 to anything but POST', async () => {
    const response = await setup({}).send({ method: 'GET' });

    expectError(response, 405, 'INVALID_INPUT');
    expect(response.headers.allow).toBe('POST');
  });
});

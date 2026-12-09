import { expect, test } from 'vitest';
import { GiftRequest } from '../../domain/gift-request.js';
import {
  LlmConfigurationError,
  LlmRateLimitedError,
  LlmTimeoutError,
  LlmUnavailableError,
} from '../../domain/llm.errors.js';
import { checkSuggestions } from '../../domain/suggestion-guardrails.js';
import { FakeGenerator } from './fake-generator.js';

const request = (exclude: string[] = []) =>
  GiftRequest.create({
    occasion: 'birthday',
    relationship: 'female_friend',
    tone: 'heartfelt',
    exclude,
  });

const signal = new AbortController().signal;

test('ok answers three messages that pass the guardrails', async () => {
  const { texts } = await new FakeGenerator('ok').generate(request(), {
    signal,
  });

  expect(texts).toHaveLength(3);
  expect(checkSuggestions(texts, request())).toEqual({ ok: true });
});

test('ok answers other messages when the ones shown are excluded', async () => {
  const generator = new FakeGenerator('ok');
  const first = await generator.generate(request(), { signal });
  const next = request(first.texts);

  const second = await generator.generate(next, { signal });

  expect(checkSuggestions(second.texts, next)).toEqual({ ok: true });
});

test('invalid_output answers messages the guardrails reject', async () => {
  const { texts } = await new FakeGenerator('invalid_output').generate(
    request(),
    { signal },
  );

  expect(checkSuggestions(texts, request()).ok).toBe(false);
});

test.each([
  ['rate_limited', LlmRateLimitedError],
  ['server_error', LlmUnavailableError],
  ['unauthorized', LlmConfigurationError],
] as const)('%s fails with %O', async (mode, error) => {
  await expect(
    new FakeGenerator(mode).generate(request(), { signal }),
  ).rejects.toBeInstanceOf(error);
});

test('timeout hangs until the attempt is aborted', async () => {
  const controller = new AbortController();
  let settled = false;
  const answer = new FakeGenerator('timeout')
    .generate(request(), { signal: controller.signal })
    .finally(() => (settled = true));

  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(settled).toBe(false);
  controller.abort();

  await expect(answer).rejects.toBeInstanceOf(LlmTimeoutError);
});

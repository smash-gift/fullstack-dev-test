import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { createNoopCache, createTtlCache } from '../src/lib/cache';
import { LlmError } from '../src/lib/errors';
import { silentLogger } from '../src/lib/logger';
import { buildFallbackSuggestions } from '../src/services/fallback';
import type { LlmClient } from '../src/services/llm.types';
import { parseSuggestions } from '../src/services/output';
import { createSuggestionService } from '../src/services/suggestionService';

const BIRTHDAY_WITH_FRIEND = { occasion: 'birthday', relationship: 'friend' };

function buildApp(
  llm: LlmClient,
  options: { rateLimitMax?: number; cacheTtlMs?: number } = {},
) {
  const cache = options.cacheTtlMs
    ? createTtlCache({ ttlMs: options.cacheTtlMs })
    : createNoopCache();

  const suggestionService = createSuggestionService({ llm, cache, logger: silentLogger });

  return createApp({
    suggestionService,
    logger: silentLogger,
    corsOrigin: 'http://localhost:3000',
    rateLimit: { windowMs: 60_000, max: options.rateLimitMax ?? 100 },
  });
}

function fakeLlm(messages: string[]): LlmClient {
  return { generateSuggestions: vi.fn().mockResolvedValue(messages) };
}

describe('POST /api/suggestions', () => {
  it('returns 2-3 suggestions from the LLM on the happy path', async () => {
    const llm = fakeLlm(['Mensagem um.', 'Mensagem dois.', 'Mensagem três.']);
    const response = await request(buildApp(llm)).post('/api/suggestions').send(BIRTHDAY_WITH_FRIEND);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      suggestions: ['Mensagem um.', 'Mensagem dois.', 'Mensagem três.'],
      fallback: false,
    });
  });

  it('falls back to safe messages when the LLM fails, without leaking details', async () => {
    const llm: LlmClient = {
      generateSuggestions: vi
        .fn()
        .mockRejectedValue(new LlmError('rate_limited', 'Gemini returned 429 quota exceeded', 429)),
    };

    const response = await request(buildApp(llm)).post('/api/suggestions').send(BIRTHDAY_WITH_FRIEND);

    expect(response.status).toBe(200);
    expect(response.body.fallback).toBe(true);
    expect(response.body.suggestions).toEqual(buildFallbackSuggestions(BIRTHDAY_WITH_FRIEND));
    expect(response.body.suggestions).toHaveLength(3);
    expect(response.text).not.toContain('429');
    expect(response.text).not.toContain('quota');
    expect(response.text).not.toContain('stack');
  });

  it('falls back when the LLM times out', async () => {
    const llm: LlmClient = {
      generateSuggestions: vi
        .fn()
        .mockRejectedValue(new LlmError('timeout', 'Gemini request exceeded 8000ms')),
    };

    const response = await request(buildApp(llm)).post('/api/suggestions').send({
      occasion: 'casamento',
      relationship: 'colega',
    });

    expect(response.status).toBe(200);
    expect(response.body.fallback).toBe(true);
    expect(response.body.suggestions).toEqual(
      buildFallbackSuggestions({ occasion: 'casamento', relationship: 'colega' }),
    );
  });

  it('rejects invalid input with a 400 envelope', async () => {
    const response = await request(buildApp(fakeLlm([])))
      .post('/api/suggestions')
      .send({ occasion: 'birthday' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_INPUT');
    expect(response.body.error.message).toContain('relationship');
  });

  it('serves a cached result without calling the LLM twice', async () => {
    const llm = fakeLlm(['Um.', 'Dois.']);
    const app = buildApp(llm, { cacheTtlMs: 60_000 });

    await request(app).post('/api/suggestions').send(BIRTHDAY_WITH_FRIEND);
    const second = await request(app).post('/api/suggestions').send(BIRTHDAY_WITH_FRIEND);

    expect(second.status).toBe(200);
    expect(llm.generateSuggestions).toHaveBeenCalledTimes(1);
  });

  it('returns 429 once the rate limit is exceeded', async () => {
    const app = buildApp(fakeLlm(['Um.', 'Dois.']), { rateLimitMax: 1 });

    const first = await request(app).post('/api/suggestions').send(BIRTHDAY_WITH_FRIEND);
    const second = await request(app).post('/api/suggestions').send(BIRTHDAY_WITH_FRIEND);

    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
    expect(second.body.error.code).toBe('RATE_LIMITED');
    expect(second.headers['retry-after']).toBeDefined();
  });

  it('rejects a body that is not valid JSON', async () => {
    const response = await request(buildApp(fakeLlm([])))
      .post('/api/suggestions')
      .set('content-type', 'application/json')
      .send('{"occasion": ');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_JSON');
  });

  it('rejects a payload larger than the 16kb limit', async () => {
    const response = await request(buildApp(fakeLlm([])))
      .post('/api/suggestions')
      .send({ occasion: 'a'.repeat(17 * 1024), relationship: 'friend' });

    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});

describe('parseSuggestions', () => {
  it('keeps at most 3 messages and removes duplicates', () => {
    const raw = JSON.stringify({
      suggestions: ['Igual.', 'Igual.', 'Outra.', 'Terceira.', 'Quarta.'],
    });

    expect(parseSuggestions(raw)).toEqual(['Igual.', 'Outra.', 'Terceira.']);
  });

  it('rejects a response with fewer than 2 usable messages', () => {
    expect(() => parseSuggestions(JSON.stringify({ suggestions: ['Só uma.'] }))).toThrow(LlmError);
  });

  it('rejects a response that is not valid JSON', () => {
    expect(() => parseSuggestions('not json at all')).toThrow(LlmError);
  });

  it('decodes HTML entities that the model sometimes returns', () => {
    const raw = JSON.stringify({
      suggestions: ['Parab&#233;ns!', 'Boa &#xE9;poca &amp; muita paz.', 'Terceira.'],
    });

    expect(parseSuggestions(raw)).toEqual([
      'Parabéns!',
      'Boa época & muita paz.',
      'Terceira.',
    ]);
  });

  it('keeps invalid numeric entities untouched instead of crashing', () => {
    const raw = JSON.stringify({ suggestions: ['Ol&#99999999;', 'Dois.'] });

    expect(parseSuggestions(raw)[0]).toBe('Ol&#99999999;');
  });
});

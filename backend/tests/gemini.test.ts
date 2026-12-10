import { describe, expect, it } from 'vitest';
import { LlmError } from '../src/lib/errors';
import { createGeminiClient } from '../src/services/llm.gemini';
import type { SuggestionRequest } from '../src/types';

const INPUT: SuggestionRequest = { occasion: 'birthday', relationship: 'friend' };

function clientWith(fetchImpl: typeof fetch, apiKey = 'test-key') {
  return createGeminiClient({ apiKey, model: 'gemini-test', timeoutMs: 50, fetchImpl });
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function geminiPayload(text: string) {
  return { candidates: [{ content: { parts: [{ text }] } }] };
}

describe('Gemini client', () => {
  it('parses a valid response into 2-3 suggestions', async () => {
    const fetchImpl = async () =>
      jsonResponse(geminiPayload(JSON.stringify({ suggestions: ['Um.', 'Dois.', 'Três.'] })));

    await expect(clientWith(fetchImpl).generateSuggestions(INPUT)).resolves.toEqual([
      'Um.',
      'Dois.',
      'Três.',
    ]);
  });

  it('maps 429 to a rate_limited failure', async () => {
    const fetchImpl = async () => jsonResponse({ error: 'quota' }, 429);

    await expect(clientWith(fetchImpl).generateSuggestions(INPUT)).rejects.toMatchObject({
      kind: 'rate_limited',
      status: 429,
    });
  });

  it('maps 5xx to a provider_error failure', async () => {
    const fetchImpl = async () => jsonResponse({ error: 'boom' }, 500);

    await expect(clientWith(fetchImpl).generateSuggestions(INPUT)).rejects.toMatchObject({
      kind: 'provider_error',
      status: 500,
    });
  });

  it('maps an aborted request to a timeout failure', async () => {
    const fetchImpl = async () => {
      throw new DOMException('timed out', 'TimeoutError');
    };

    await expect(clientWith(fetchImpl).generateSuggestions(INPUT)).rejects.toMatchObject({
      kind: 'timeout',
    });
  });

  it('maps a network failure to a network error', async () => {
    const fetchImpl = async () => {
      throw new TypeError('fetch failed');
    };

    await expect(clientWith(fetchImpl).generateSuggestions(INPUT)).rejects.toMatchObject({
      kind: 'network',
    });
  });

  it('rejects when the model returns text that is not the expected JSON', async () => {
    const fetchImpl = async () => jsonResponse(geminiPayload('desculpe, não consigo'));

    await expect(clientWith(fetchImpl).generateSuggestions(INPUT)).rejects.toMatchObject({
      kind: 'invalid_output',
    });
  });

  it('rejects when the model returns no candidates', async () => {
    const fetchImpl = async () => jsonResponse({ candidates: [] });

    await expect(clientWith(fetchImpl).generateSuggestions(INPUT)).rejects.toMatchObject({
      kind: 'invalid_output',
    });
  });

  it('fails fast when the API key is missing', async () => {
    const fetchImpl = async () => jsonResponse(geminiPayload('{}'));
    const client = clientWith(fetchImpl, '');

    await expect(client.generateSuggestions(INPUT)).rejects.toBeInstanceOf(LlmError);
    await expect(client.generateSuggestions(INPUT)).rejects.toMatchObject({
      kind: 'not_configured',
    });
  });
});

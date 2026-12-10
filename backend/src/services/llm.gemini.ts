import { LlmError } from '../lib/errors';
import type { SuggestionRequest } from '../types';
import type { LlmClient } from './llm.types';
import { parseSuggestions } from './output';
import { buildPrompt } from './prompt';

const API_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    suggestions: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: ['suggestions'],
} as const;

interface GeminiPart {
  text?: string;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiPart[];
    };
  }>;
}

function extractText(payload: GeminiResponse | null): string {
  const parts = payload?.candidates?.[0]?.content?.parts ?? [];
  return parts.map((part) => part.text ?? '').join('').trim();
}

function isAbortError(error: unknown): boolean {
  const name = (error as { name?: unknown } | null)?.name;
  return name === 'TimeoutError' || name === 'AbortError';
}

/**
 * Gemini implementation of LlmClient.
 *
 * Uses the REST API directly with the global `fetch` instead of an SDK: one file,
 * no provider lock-in in the rest of the app, and trivial to replace in tests.
 */
export function createGeminiClient(options: {
  apiKey: string;
  model: string;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}): LlmClient {
  const doFetch = options.fetchImpl ?? fetch;

  return {
    async generateSuggestions(input: SuggestionRequest): Promise<string[]> {
      if (!options.apiKey) {
        throw new LlmError('not_configured', 'GEMINI_API_KEY is not set');
      }

      const url = `${API_BASE_URL}/${encodeURIComponent(options.model)}:generateContent`;
      let response: Response;

      try {
        response = await doFetch(url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': options.apiKey,
          },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: buildPrompt(input) }] }],
            generationConfig: {
              temperature: 0.8,
              candidateCount: 1,
              maxOutputTokens: 512,
              responseMimeType: 'application/json',
              responseSchema: RESPONSE_SCHEMA,
            },
          }),
          signal: AbortSignal.timeout(options.timeoutMs),
        });
      } catch (error) {
        if (isAbortError(error)) {
          throw new LlmError('timeout', `Gemini request exceeded ${options.timeoutMs}ms`);
        }

        throw new LlmError(
          'network',
          error instanceof Error ? error.message : 'Unknown network error',
        );
      }

      if (response.status === 429) {
        throw new LlmError('rate_limited', 'Gemini returned 429 (quota or rate limit)', 429);
      }

      if (!response.ok) {
        throw new LlmError(
          'provider_error',
          `Gemini returned HTTP ${response.status}`,
          response.status,
        );
      }

      const payload = (await response.json().catch(() => null)) as GeminiResponse | null;
      const text = extractText(payload);

      if (!text) {
        throw new LlmError('invalid_output', 'Gemini returned no text content');
      }

      return parseSuggestions(text);
    },
  };
}

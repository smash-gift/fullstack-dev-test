import { z } from 'zod';
import { createApiClient } from '../../shared/lib/api-client';
import type { SuggestionsInput, SuggestionsResult } from './types';

const client = createApiClient();

const responseSchema = z.object({
  requestId: z.string(),
  source: z.enum(['llm', 'cache', 'fallback']),
  suggestions: z.array(z.object({ id: z.string(), text: z.string() })),
});

export async function requestSuggestions(
  input: SuggestionsInput,
  regenerate: boolean,
  signal: AbortSignal,
): Promise<SuggestionsResult> {
  return client.request('/api/suggestions', {
    method: 'POST',
    // Always explicit (false on first ask): the request shape never depends on omission.
    body: { ...input, regenerate },
    signal,
    parse: (data) => responseSchema.parse(data),
  });
}

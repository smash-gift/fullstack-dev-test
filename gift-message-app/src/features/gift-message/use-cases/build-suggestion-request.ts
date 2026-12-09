import { z } from 'zod';
import {
  type SuggestionRequest,
  suggestionRequestSchema,
  toneSchema,
} from '@/features/gift-message/model/contract';

// The API's rule (FR-03), checked here so a typo gets a message without a request.
const LABEL = /^(?=.*\p{L})[\p{L}\p{M}' -]{2,50}$/u;
const MAX_EXCLUDE = 6;
const MAX_EXCLUDE_LENGTH = 200;

const normalizeLabel = (raw: string) =>
  raw
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    // iOS keyboards type a curly apostrophe.
    .replaceAll('’', "'");

const labelSchema = z
  .string()
  .transform(normalizeLabel)
  .pipe(
    z
      .string()
      .regex(LABEL, 'Use de 2 a 50 letras, espaços, hífens ou apóstrofos.'),
  );

export const suggestionFormSchema = z.object({
  occasion: labelSchema,
  relationship: labelSchema,
  tone: toneSchema,
});

export type SuggestionFormValues = z.input<typeof suggestionFormSchema>;

export function buildSuggestionRequest(
  values: SuggestionFormValues,
  exclude: readonly string[],
): SuggestionRequest {
  return suggestionRequestSchema.parse({
    ...suggestionFormSchema.parse(values),
    exclude: fitExclude(exclude),
  });
}

// The contract shows texts up to 280 characters but excludes only up to 200:
// the API compares trimmed texts, and a longer one is left out, not refused.
// When there are more than the API takes, the most recent are kept.
function fitExclude(exclude: readonly string[]): string[] {
  return exclude
    .map((text) => text.trim())
    .filter((text) => text.length <= MAX_EXCLUDE_LENGTH)
    .slice(-MAX_EXCLUDE);
}

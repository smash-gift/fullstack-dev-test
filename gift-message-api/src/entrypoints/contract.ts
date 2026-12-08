// Shape and limits only: GiftRequest (domain) normalizes and checks characters.
import { z } from 'zod';

export const toneSchema = z.enum(['heartfelt', 'formal', 'funny']);

const labelSchema = z.string().trim().min(2).max(50);

export const suggestionRequestSchema = z.object({
  occasion: labelSchema,
  relationship: labelSchema,
  tone: toneSchema.default('heartfelt'),
  exclude: z.array(z.string().max(200)).max(6).default([]),
});

export const suggestionSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1).max(280),
});

export const suggestionResponseSchema = z.object({
  requestId: z.uuid(),
  source: z.enum(['llm', 'cache', 'fallback']),
  suggestions: z.array(suggestionSchema).min(2).max(3),
});

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.enum([
      'INVALID_INPUT',
      'UNAUTHENTICATED',
      'RATE_LIMITED',
      'INTERNAL_ERROR',
    ]),
    message: z.string(),
  }),
  requestId: z.uuid(),
});

export type Tone = z.infer<typeof toneSchema>;
export type SuggestionRequest = z.infer<typeof suggestionRequestSchema>;
export type Suggestion = z.infer<typeof suggestionSchema>;
export type SuggestionResponse = z.infer<typeof suggestionResponseSchema>;
export type ApiError = z.infer<typeof apiErrorSchema>;

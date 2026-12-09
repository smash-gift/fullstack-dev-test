import type { z } from 'zod';
import type {
  apiErrorSchema,
  suggestionRequestSchema,
  suggestionResponseSchema,
  suggestionSchema,
  toneSchema,
} from './contract.js';

export type Tone = z.infer<typeof toneSchema>;
export type SuggestionRequest = z.infer<typeof suggestionRequestSchema>;
export type Suggestion = z.infer<typeof suggestionSchema>;
export type SuggestionResponse = z.infer<typeof suggestionResponseSchema>;
export type ApiError = z.infer<typeof apiErrorSchema>;

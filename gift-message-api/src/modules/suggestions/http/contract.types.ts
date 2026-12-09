import type { z } from 'zod';
import type {
  apiErrorSchema,
  suggestionRequestSchema,
  suggestionResponseSchema,
} from './contract.js';

export type SuggestionRequest = z.infer<typeof suggestionRequestSchema>;
export type SuggestionResponse = z.infer<typeof suggestionResponseSchema>;
export type ApiError = z.infer<typeof apiErrorSchema>;

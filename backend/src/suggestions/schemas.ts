import { z } from "zod";

/** Body of POST /v1/suggestions. Stricter rules (length, characters) arrive with input validation. */
export const suggestionsRequestSchema = z.object({
  occasion: z.string().trim().min(1),
  relationship: z.string().trim().min(1),
});

export type SuggestionsRequest = z.infer<typeof suggestionsRequestSchema>;

/** The model's output, re-validated after Structured Outputs. */
export const llmSuggestionsSchema = z.object({
  suggestions: z.array(z.string().trim().min(1).max(200)).length(3),
});

export type SuggestionSource = "llm" | "fallback";

export type SuggestionsResponse = {
  suggestions: string[];
  source: SuggestionSource;
};

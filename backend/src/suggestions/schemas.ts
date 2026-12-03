import { z } from "zod";

const label = z
  .string({ error: "Required" })
  .trim()
  .min(2, "Must have at least 2 characters")
  .max(40, "Must have at most 40 characters")
  .regex(/^[\p{L}\p{N} '’&,.-]+$/u, "Only letters, numbers, spaces and basic punctuation");

export const suggestionRequestSchema = z.object({
  occasion: label,
  relationship: label,
});

export type SuggestionRequest = z.infer<typeof suggestionRequestSchema>;

export type SuggestionSource = "llm" | "cache" | "fallback";

export interface SuggestionResponse {
  suggestions: string[];
  source: SuggestionSource;
}

export const MIN_SUGGESTIONS = 2;
export const MAX_SUGGESTIONS = 3;
export const MAX_SUGGESTION_LENGTH = 220;

const suggestionText = z.string().trim().min(1).max(MAX_SUGGESTION_LENGTH);

export const llmOutputSchema = z.object({
  suggestions: z
    .array(z.unknown())
    .transform((items) => {
      const valid = items.flatMap((item) => {
        const parsed = suggestionText.safeParse(item);
        return parsed.success ? [parsed.data] : [];
      });
      return [...new Set(valid)].slice(0, MAX_SUGGESTIONS);
    })
    .refine((items) => items.length >= MIN_SUGGESTIONS, "Not enough valid distinct suggestions"),
});

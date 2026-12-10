import { z } from "zod";

/** Letters (any language), spaces, and basic punctuation: . , ' ’ - & */
const LABEL_PATTERN = /^[\p{L}\p{M}\s.,'’&-]+$/u;

function label(field: string) {
  return z
    .string({ error: `${field} is required.` })
    .trim()
    .min(2, `${field} must be at least 2 characters.`)
    .max(40, `${field} must be at most 40 characters.`)
    .regex(LABEL_PATTERN, `${field} can only contain letters, spaces and basic punctuation.`);
}

/** Body of POST /v1/suggestions. */
export const suggestionsRequestSchema = z.object(
  {
    occasion: label("Occasion"),
    relationship: label("Relationship"),
  },
  { error: "Send a JSON object with occasion and relationship." },
);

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

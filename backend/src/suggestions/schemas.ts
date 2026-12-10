import { z } from "zod";

import type { Message } from "./message-bank.js";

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

/** Ids of messages the person has already seen, so the next answer brings new ones. */
const seenSchema = z
  .array(z.string().regex(/^[A-Za-z0-9-]{1,40}$/, "Seen ids must be message ids."), {
    error: "Seen must be a list of message ids.",
  })
  .max(100, "Seen can list at most 100 message ids.")
  .default([]);

/** Body of POST /v1/suggestions. */
export const suggestionsRequestSchema = z.object(
  {
    occasion: label("Occasion"),
    relationship: label("Relationship"),
    seen: seenSchema,
  },
  { error: "Send a JSON object with occasion and relationship." },
);

export type SuggestionsRequest = z.infer<typeof suggestionsRequestSchema>;

/** The model's output, re-validated after Structured Outputs. */
export const llmSuggestionsSchema = z.object({
  suggestions: z.array(z.string().trim().min(1).max(200)).length(3),
});

/**
 * Where the messages came from: the message bank (no LLM call), the LLM, or the curated
 * fallback messages when the LLM failed.
 */
export type SuggestionSource = "bank" | "llm" | "fallback";

export type SuggestionsResponse = {
  suggestions: Message[];
  source: SuggestionSource;
};

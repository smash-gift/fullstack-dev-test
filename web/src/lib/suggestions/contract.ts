import { z } from "zod";

export const LABEL_MIN = 2;
export const LABEL_MAX = 40;

const label = z
  .string({ error: "Required" })
  .trim()
  .min(LABEL_MIN, `Must have at least ${LABEL_MIN} characters`)
  .max(LABEL_MAX, `Must have at most ${LABEL_MAX} characters`)
  .regex(/^[\p{L}\p{N} '’&,.-]+$/u, "Only letters, numbers, spaces and basic punctuation");

export const suggestionRequestSchema = z.object({
  occasion: label,
  relationship: label,
});

export type SuggestionRequest = z.infer<typeof suggestionRequestSchema>;

export const suggestionResponseSchema = z.object({
  suggestions: z.array(z.string().min(1)).min(2).max(3),
  source: z.enum(["llm", "cache", "fallback"]),
});

export type SuggestionResponse = z.infer<typeof suggestionResponseSchema>;

export const errorCodeSchema = z.enum(["INVALID_INPUT", "RATE_LIMITED", "UPSTREAM_UNAVAILABLE", "INTERNAL_ERROR"]);

export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const errorResponseSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    fields: z.record(z.string(), z.array(z.string())).optional(),
  }),
});

export type ErrorResponse = z.infer<typeof errorResponseSchema>;

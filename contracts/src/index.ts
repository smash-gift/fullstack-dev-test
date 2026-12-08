// Shared API contract (SPEC §4): only what backend and web must know identically.
import { z } from "zod";

export const OCCASION_KEYS = [
  "birthday",
  "wedding",
  "thank_you",
  "graduation",
  "new_baby",
  "get_well",
  "sympathy",
] as const;
export type OccasionKey = (typeof OCCASION_KEYS)[number];

export const CATEGORIES = [...OCCASION_KEYS, "general"] as const;
export const CategorySchema = z.enum(CATEGORIES);
export type Category = z.infer<typeof CategorySchema>;

export const ERROR_CODES = [
  "INVALID_INPUT",
  "NOT_FOUND",
  "RATE_LIMITED",
  "INTERNAL_ERROR",
  "UPSTREAM_UNAVAILABLE",
] as const;
export const ErrorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const FIELD_MIN_CHARS = 2;
export const FIELD_MAX_CHARS = 50;

// \p{M} keeps combining accents and the vowel signs of non-Latin scripts valid.
const ALLOWED_CHARS = /^[\p{L}\p{M}\p{Nd} '\-&,.]*$/u;
const LENGTH_MESSAGE = `Use ${FIELD_MIN_CHARS} to ${FIELD_MAX_CHARS} characters`;

function normalize(value: string): string {
  return (
    value
      .normalize("NFC")
      // Mobile keyboards type curly apostrophes by default.
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/\s+/g, " ")
      .trim()
  );
}

const InputFieldSchema = z
  .string()
  .overwrite(normalize)
  .min(FIELD_MIN_CHARS, LENGTH_MESSAGE)
  .max(FIELD_MAX_CHARS, LENGTH_MESSAGE)
  .regex(ALLOWED_CHARS, "Use only letters, numbers, spaces and ' - & , .");

export const SuggestionRequestSchema = z.object({
  occasion: InputFieldSchema,
  relationship: InputFieldSchema,
  regenerate: z.boolean().default(false),
});
export type SuggestionRequestInput = z.input<typeof SuggestionRequestSchema>;
export type SuggestionRequest = z.output<typeof SuggestionRequestSchema>;

// guid, not uuid: the backend echoes any well-formed incoming X-Request-Id.
const RequestIdSchema = z.guid();

export const SuggestionSourceSchema = z.enum(["llm", "fallback"]);
export type SuggestionSource = z.infer<typeof SuggestionSourceSchema>;

export const SuggestionResponseSchema = z.object({
  suggestions: z.array(z.string()).min(2).max(3),
  source: SuggestionSourceSchema,
  /** Present only when source is "fallback". */
  category: CategorySchema.optional(),
  requestId: RequestIdSchema,
});
export type SuggestionResponse = z.infer<typeof SuggestionResponseSchema>;

export const ErrorResponseSchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string(),
    fields: z.array(z.string()).optional(),
  }),
  requestId: RequestIdSchema,
});
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;

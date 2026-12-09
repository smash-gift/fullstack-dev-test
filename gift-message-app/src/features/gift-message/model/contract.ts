// The app's own copy of the API contract: specs/spec.md is the reference, and
// a change there updates this file and the API's contract.ts together.
import { z } from 'zod';

const occasionSchema = z.enum([
  'birthday',
  'wedding_anniversary',
  'wedding',
  'graduation',
  'baby_shower',
  'thank_you',
  'get_well',
  'christmas',
  'mothers_day',
  'fathers_day',
  'retirement',
  'new_home',
]);

const relationshipSchema = z.enum([
  'female_friend',
  'male_friend',
  'girlfriend',
  'boyfriend',
  'wife',
  'husband',
  'mother',
  'father',
  'sister',
  'brother',
  'grandmother',
  'grandfather',
  'coworker',
  'boss',
  'female_teacher',
  'male_teacher',
]);

export const toneSchema = z.enum(['heartfelt', 'formal', 'funny']);

// Free text, when the user types something outside the lists.
const labelSchema = z.string().trim().min(2).max(50);

export const suggestionRequestSchema = z.object({
  occasion: z.union([occasionSchema, labelSchema]),
  relationship: z.union([relationshipSchema, labelSchema]),
  tone: toneSchema.default('heartfelt'),
  exclude: z.array(z.string().max(200)).max(6).default([]),
});

const suggestionSchema = z.object({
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

export type Occasion = z.infer<typeof occasionSchema>;
export type Relationship = z.infer<typeof relationshipSchema>;
export type Tone = z.infer<typeof toneSchema>;
export type SuggestionRequest = z.infer<typeof suggestionRequestSchema>;
export type Suggestion = z.infer<typeof suggestionSchema>;
export type SuggestionResponse = z.infer<typeof suggestionResponseSchema>;
export type ApiErrorCode = z.infer<typeof apiErrorSchema>['error']['code'];

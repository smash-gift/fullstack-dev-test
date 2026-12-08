import type { Category, ErrorCode, SuggestionRequest, SuggestionResponse } from "@gift/contracts";

export interface SuggestionError {
  /** API error codes, plus the failures only the browser can see. */
  code: ErrorCode | "NETWORK" | "TIMEOUT";
  /** Invalid field names, for INVALID_INPUT. */
  fields?: string[];
  /** From Retry-After, for RATE_LIMITED. */
  retryAfterSeconds?: number;
}

/** `request` is kept so "Generate new ones" can resend the same inputs. */
export type SuggestionState =
  | { status: "idle" }
  | { status: "loading"; request: SuggestionRequest }
  | { status: "success"; request: SuggestionRequest; suggestions: string[] }
  | { status: "fallback"; request: SuggestionRequest; suggestions: string[]; category: Category }
  | { status: "error"; request: SuggestionRequest; error: SuggestionError };

export type SuggestionAction =
  | { type: "submitted"; request: SuggestionRequest }
  | { type: "succeeded"; response: SuggestionResponse }
  | { type: "failed"; error: SuggestionError };

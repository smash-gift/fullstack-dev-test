import type { Category, OccasionKey } from "@gift/contracts";
import { FIELD_NAMES, type FieldName } from "./fields";
import type { SuggestionError, SuggestionState } from "./state";

const OCCASION_LABELS: Record<OccasionKey, string> = {
  birthday: "birthdays",
  wedding: "weddings",
  thank_you: "thank-you notes",
  graduation: "graduations",
  new_baby: "new babies",
  get_well: "get-well wishes",
  sympathy: "sympathy cards",
};

/** Window of the backend rate limit, used when Retry-After is missing. */
const DEFAULT_RETRY_SECONDS = 60;
const GENERIC_ERROR = "We couldn't get suggestions right now. Please try again.";

export const SERVER_FIELD_ERROR = "Check this field";

export function fallbackTitle(category: Category): string {
  return category === "general"
    ? "Classic messages you can use"
    : `Popular messages for ${OCCASION_LABELS[category]}`;
}

export function resultsTitle(
  state: Extract<SuggestionState, { status: "success" | "fallback" }>,
): string {
  return state.status === "success" ? "Suggestions for you" : fallbackTitle(state.category);
}

export function invalidFields(error: SuggestionError): FieldName[] {
  if (error.code !== "INVALID_INPUT") return [];
  return FIELD_NAMES.filter((name) => error.fields?.includes(name));
}

/** `null` when the error is fully explained by the inline field errors. */
export function errorMessage(error: SuggestionError): string | null {
  if (error.code === "RATE_LIMITED") {
    const seconds = error.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS;
    return `You're going a bit fast. Try again in ${seconds} seconds.`;
  }
  return invalidFields(error).length > 0 ? null : GENERIC_ERROR;
}

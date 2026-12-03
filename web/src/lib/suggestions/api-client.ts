import {
  errorResponseSchema,
  suggestionResponseSchema,
  type ErrorCode,
  type SuggestionRequest,
  type SuggestionResponse,
} from "./contract";

export type ApiFailure = {
  code: ErrorCode | "NETWORK_ERROR";
  message: string;
  fields?: Record<string, string[]>;
};

export type ApiResult = { success: true; data: SuggestionResponse } | { success: false; error: ApiFailure };

const GENERIC_FAILURE: ApiFailure = {
  code: "INTERNAL_ERROR",
  message: "Something went wrong. Please try again.",
};

export async function fetchSuggestions(input: SuggestionRequest, signal?: AbortSignal): Promise<ApiResult> {
  let response: Response;
  try {
    response = await fetch("/api/suggestions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    return {
      success: false,
      error: { code: "NETWORK_ERROR", message: "Could not reach the server. Check your connection and try again." },
    };
  }

  const json: unknown = await response.json().catch(() => null);

  if (response.ok) {
    const parsed = suggestionResponseSchema.safeParse(json);
    return parsed.success ? { success: true, data: parsed.data } : { success: false, error: GENERIC_FAILURE };
  }

  const parsed = errorResponseSchema.safeParse(json);
  return { success: false, error: parsed.success ? parsed.data.error : GENERIC_FAILURE };
}

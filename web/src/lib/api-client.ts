import { z } from "zod";

import { GENERIC_ERROR_MESSAGE } from "./api-errors";
import type { SuggestionsRequest, SuggestionsResponse } from "./suggestions";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const suggestionsResponseSchema = z.object({
  suggestions: z.array(z.object({ id: z.string(), text: z.string() })),
  source: z.enum(["bank", "llm", "fallback"]),
});

const apiErrorBodySchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

/** Asks the app's Route Handler for suggestions. The browser never calls the backend directly. */
export async function fetchSuggestions(
  request: SuggestionsRequest,
  signal?: AbortSignal,
): Promise<SuggestionsResponse> {
  const response = await fetch("/api/suggestions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const parsed = apiErrorBodySchema.safeParse(body);
    // Only client errors carry a message meant for the person; server errors stay generic.
    throw parsed.success && response.status < 500
      ? new ApiError(response.status, parsed.data.error.code, parsed.data.error.message)
      : new ApiError(response.status, parsed.data?.error.code ?? "UNKNOWN", GENERIC_ERROR_MESSAGE);
  }

  const parsed = suggestionsResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(response.status, "INVALID_RESPONSE", GENERIC_ERROR_MESSAGE);
  }
  return parsed.data;
}

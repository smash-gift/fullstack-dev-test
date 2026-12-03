import "server-only";

import {
  errorResponseSchema,
  suggestionResponseSchema,
  type ErrorResponse,
  type SuggestionRequest,
  type SuggestionResponse,
} from "@/lib/suggestions/contract";

const DEFAULT_API_URL = "http://localhost:4000";
const BACKEND_TIMEOUT_MS = 20_000;

export type BackendResult =
  | { status: 200; body: SuggestionResponse; retryAfter?: undefined }
  | { status: 400 | 429 | 502; body: ErrorResponse; retryAfter?: string };

export function backendBaseUrl(): string {
  return (process.env.API_URL ?? DEFAULT_API_URL).replace(/\/+$/, "");
}

const UNAVAILABLE: BackendResult = {
  status: 502,
  body: {
    error: {
      code: "UPSTREAM_UNAVAILABLE",
      message: "The suggestion service is unavailable right now. Please try again in a moment.",
    },
  },
};

export async function requestSuggestions(input: SuggestionRequest, clientIp?: string): Promise<BackendResult> {
  let response: Response;
  try {
    response = await fetch(`${backendBaseUrl()}/v1/suggestions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(clientIp && { "X-Forwarded-For": clientIp }),
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    console.error("suggestions backend unreachable", error);
    return UNAVAILABLE;
  }

  const json: unknown = await response.json().catch(() => null);

  if (response.status === 200) {
    const parsed = suggestionResponseSchema.safeParse(json);
    if (parsed.success) return { status: 200, body: parsed.data };
    console.error("suggestions backend returned an unexpected body", parsed.error);
    return UNAVAILABLE;
  }

  if (response.status === 400 || response.status === 429) {
    const parsed = errorResponseSchema.safeParse(json);
    if (parsed.success) {
      return {
        status: response.status,
        body: parsed.data,
        retryAfter: response.headers.get("retry-after") ?? undefined,
      };
    }
  }

  console.error("suggestions backend failed", response.status);
  return UNAVAILABLE;
}

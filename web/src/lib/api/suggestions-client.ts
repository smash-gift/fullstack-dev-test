import {
  ErrorResponseSchema,
  SuggestionResponseSchema,
  type SuggestionRequest,
  type SuggestionResponse,
} from "@gift/contracts";
import type { SuggestionError } from "@/features/suggestions/model/state";

export const CLIENT_TIMEOUT_MS = 10_000;

export type SuggestionsResult =
  | { kind: "success"; response: SuggestionResponse }
  | { kind: "error"; error: SuggestionError }
  /** The caller gave up on the request; there is nothing to show. */
  | { kind: "aborted" };

export async function requestSuggestions(
  request: SuggestionRequest,
  { signal }: { signal?: AbortSignal } = {},
): Promise<SuggestionsResult> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort);
  if (signal?.aborted) abort();

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    abort();
  }, CLIENT_TIMEOUT_MS);

  try {
    const response = await fetch("/api/suggestions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
    const body = parseJson(await response.text());

    if (response.ok) {
      const parsed = SuggestionResponseSchema.safeParse(body);
      return parsed.success
        ? { kind: "success", response: parsed.data }
        : { kind: "error", error: { code: "INTERNAL_ERROR" } };
    }
    return { kind: "error", error: toError(response, body) };
  } catch {
    if (signal?.aborted) return { kind: "aborted" };
    return { kind: "error", error: { code: timedOut ? "TIMEOUT" : "NETWORK" } };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function toError(response: Response, body: unknown): SuggestionError {
  const parsed = ErrorResponseSchema.safeParse(body);
  const code = parsed.success
    ? parsed.data.error.code
    : response.status === 429
      ? "RATE_LIMITED"
      : "INTERNAL_ERROR";

  if (code === "RATE_LIMITED") {
    const seconds = Number(response.headers.get("retry-after"));
    return Number.isInteger(seconds) && seconds > 0
      ? { code, retryAfterSeconds: seconds }
      : { code };
  }
  const fields = parsed.success ? parsed.data.error.fields : undefined;
  return fields ? { code, fields } : { code };
}

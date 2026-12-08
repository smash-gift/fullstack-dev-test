export type LlmFailure =
  | { kind: "timeout" }
  | { kind: "rate_limited"; retryAfterMs?: number } // provider 429
  | { kind: "unavailable"; status?: number } // provider 5xx or network error
  | { kind: "config"; status?: number } // missing key, 401/403, 400 from our request
  | { kind: "blocked" } // safety filter
  | { kind: "truncated" } // max tokens
  | { kind: "invalid_output" }; // schema/filter failure

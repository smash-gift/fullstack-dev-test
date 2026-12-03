import type { SuggestionRequest } from "../suggestions/schemas.js";

export type LlmErrorKind =
  | "not_configured"
  | "timeout"
  | "rate_limited"
  | "server_error"
  | "client_error"
  | "invalid_output"
  | "network"
  | "unexpected";

const RETRYABLE_KINDS: ReadonlySet<LlmErrorKind> = new Set(["timeout", "rate_limited", "server_error", "network"]);

export class LlmError extends Error {
  readonly retryable: boolean;

  constructor(
    readonly kind: LlmErrorKind,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "LlmError";
    this.retryable = RETRYABLE_KINDS.has(kind);
  }
}

export interface LlmProvider {
  readonly name: string;
  generateSuggestions(input: SuggestionRequest, signal: AbortSignal): Promise<string[]>;
}

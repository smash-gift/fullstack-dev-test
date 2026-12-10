/** A prompt split into fixed instructions and the user's data. */
export type Prompt = {
  instructions: string;
  input: string;
};

/** Tokens a call used, when the provider reports them. */
export type LlmUsage = {
  inputTokens: number;
  outputTokens: number;
};

/** What a single model call produced, before any validation. */
export type LlmResult =
  | { kind: "text"; text: string; usage?: LlmUsage }
  | { kind: "refusal"; refusal: string };

export type GenerateOptions = {
  signal?: AbortSignal;
};

/**
 * One raw call to a language model. Implementations do no retries, validation or fallback:
 * the suggestion service owns those policies. Implementations report provider failures as
 * `LlmProviderError`.
 */
export interface LlmProvider {
  generate(prompt: Prompt, options?: GenerateOptions): Promise<LlmResult>;
}

export type LlmFailureReason =
  | "timeout"
  | "network"
  | "rate_limited"
  | "server_error"
  | "auth"
  | "bad_request"
  | "incomplete"
  | "not_configured";

/** Only these get a retry: a timeout, a 429 or a 5xx may succeed a moment later. */
const TRANSIENT_REASONS: ReadonlySet<LlmFailureReason> = new Set([
  "timeout",
  "rate_limited",
  "server_error",
]);

/** A provider call that failed, classified so the service can decide whether to retry. */
export class LlmProviderError extends Error {
  readonly reason: LlmFailureReason;

  constructor(reason: LlmFailureReason, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "LlmProviderError";
    this.reason = reason;
  }

  get transient(): boolean {
    return TRANSIENT_REASONS.has(this.reason);
  }
}

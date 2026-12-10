export type LlmErrorKind =
  | 'not_configured'
  | 'timeout'
  | 'rate_limited'
  | 'provider_error'
  | 'network'
  | 'invalid_output';

/**
 * Internal error type for anything that goes wrong while talking to the LLM.
 * Its message is logged on the server and never sent to the client.
 */
export class LlmError extends Error {
  constructor(
    readonly kind: LlmErrorKind,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'LlmError';
  }
}

import { AppError } from '../../../shared/errors/app.error.js';

export type LlmFailureKind =
  | 'timeout'
  | 'rate_limited'
  | 'unavailable'
  | 'configuration'
  | 'invalid_output';

export abstract class LlmError extends AppError {
  readonly code = 'LLM_FAILED';
  abstract readonly kind: LlmFailureKind;
  abstract readonly retryable: boolean;
}

export class LlmTimeoutError extends LlmError {
  readonly kind = 'timeout';
  readonly retryable = true;

  constructor(options?: ErrorOptions) {
    super('The model did not answer in time.', options);
  }
}

export class LlmRateLimitedError extends LlmError {
  readonly kind = 'rate_limited';
  readonly retryable = true;

  constructor(
    readonly retryAfterMs?: number,
    options?: ErrorOptions,
  ) {
    super('The model provider is rate limiting us.', options);
  }
}

export class LlmUnavailableError extends LlmError {
  readonly kind = 'unavailable';
  readonly retryable = true;

  constructor(options?: ErrorOptions) {
    super('The model provider is unavailable.', options);
  }
}

export class LlmConfigurationError extends LlmError {
  readonly kind = 'configuration';
  readonly retryable = false;

  constructor(options?: ErrorOptions) {
    super('The model provider refused our configuration.', options);
  }
}

export class LlmInvalidOutputError extends LlmError {
  readonly kind = 'invalid_output';
  readonly retryable = false;

  constructor(
    readonly reason: string,
    options?: ErrorOptions,
  ) {
    super(`The model returned invalid output: ${reason}.`, options);
  }
}

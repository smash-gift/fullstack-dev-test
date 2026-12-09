export type ErrorCode =
  'INVALID_INPUT' | 'UNAUTHENTICATED' | 'RATE_LIMITED' | 'LLM_FAILED';

export abstract class AppError extends Error {
  abstract readonly code: ErrorCode;

  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  readonly code = 'INVALID_INPUT';
}

export class UnauthenticatedError extends AppError {
  readonly code = 'UNAUTHENTICATED';

  constructor(options?: ErrorOptions) {
    super('A valid ID token is required.', options);
  }
}

export class RateLimitedError extends AppError {
  readonly code = 'RATE_LIMITED';

  constructor(readonly retryAfterSeconds: number) {
    super('Too many requests. Try again later.');
  }
}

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

export type ErrorCode =
  'INVALID_INPUT' | 'UNAUTHENTICATED' | 'RATE_LIMITED' | 'LLM_FAILED';

export abstract class AppError extends Error {
  abstract readonly code: ErrorCode;

  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

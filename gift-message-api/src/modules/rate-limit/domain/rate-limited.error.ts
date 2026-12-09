import { AppError } from '../../../shared/errors/app.error.js';

export class RateLimitedError extends AppError {
  readonly code = 'RATE_LIMITED';

  constructor(readonly retryAfterSeconds: number) {
    super('Too many requests. Try again later.');
  }
}

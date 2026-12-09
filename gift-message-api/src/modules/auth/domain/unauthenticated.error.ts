import { AppError } from '../../../shared/errors/app.error.js';

export class UnauthenticatedError extends AppError {
  readonly code = 'UNAUTHENTICATED';

  constructor(options?: ErrorOptions) {
    super('A valid ID token is required.', options);
  }
}

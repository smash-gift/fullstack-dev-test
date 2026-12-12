// Plain data (not an Error subclass): validation failures are expected outcomes carried inside a
// Result, so no stack trace is captured and the shape serialises cleanly to an HTTP problem body.
export interface ValidationError {
  readonly code: 'validation';
  /** Dotted path of the offending input, e.g. `occasion.label`. */
  readonly field: string;
  readonly message: string;
}

export const validationError = (field: string, message: string): ValidationError => ({
  code: 'validation',
  field,
  message,
});

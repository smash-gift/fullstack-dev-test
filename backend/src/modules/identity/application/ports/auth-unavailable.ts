// What may be kept of the failure that caused an outage: name and code only. The message is
// dropped because provider and driver messages can quote a token, a cookie or stored data.
export interface FailureCause {
  readonly name: string;
  readonly code?: string;
}

export const causeOf = (error: unknown): FailureCause => {
  if (!(error instanceof Error)) return { name: typeof error };
  const code = (error as { code?: unknown }).code;
  const printable = typeof code === 'string' || typeof code === 'number';
  return printable ? { name: error.name, code: String(code) } : { name: error.name };
};

// Firebase Auth (or the tenant store) could not give a verdict: network, outage, quota. Thrown, not
// returned, so that every caller has to choose; ours all fail closed.
export class AuthUnavailableError extends Error {
  constructor(override readonly cause?: FailureCause) {
    super('Authentication provider is unavailable');
    this.name = 'AuthUnavailableError';
  }
}

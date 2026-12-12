import type { FailureCause } from './ports/auth-unavailable.js';

// Outcomes the HTTP adapters turn into 401 / 403 / 503. Kept free of HTTP on purpose.
export type ForbiddenReason =
  | 'tenant-claim-invalid'
  | 'tenant-mismatch'
  | 'tenant-not-found'
  | 'tenant-record-invalid'
  | 'tenant-inactive';

export type AuthFailure =
  | { readonly code: 'unauthenticated' }
  | { readonly code: 'forbidden'; readonly reason: ForbiddenReason }
  // `cause` (name/code only) is for the caller's log line; it never reaches the client.
  | { readonly code: 'auth-unavailable'; readonly cause?: FailureCause };

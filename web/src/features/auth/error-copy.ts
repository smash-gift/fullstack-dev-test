import { ApiError } from '../../shared/lib/api-client';

const COPY = {
  invalidCredentials: 'Incorrect email or password.',
  tooManyAttempts: 'Too many attempts. Wait a few minutes and try again.',
  network: 'We could not reach the server. Check your connection and try again.',
  signInAgain: 'Please sign in again.',
  wrongWorkspace: 'This account does not belong to this workspace.',
  inactiveWorkspace: 'This workspace is not active.',
  unverifiedRequest: 'We could not verify this request. Reload the page and try again.',
  unavailable: 'Sign-in is temporarily unavailable. Try again shortly.',
  generic: 'Something went wrong. Please try again.',
} as const;

// Fixed tables: the UI vocabulary is closed, so neither SDK text nor server `message` can reach
// the screen (it could name internals or, for credentials, help enumerate accounts).
const FIREBASE_COPY: Readonly<Record<string, string>> = {
  'auth/invalid-credential': COPY.invalidCredentials,
  // Older SDK/emulator codes: same copy as a wrong password, so unknown, disabled or malformed
  // accounts are not revealed.
  'auth/user-not-found': COPY.invalidCredentials,
  'auth/wrong-password': COPY.invalidCredentials,
  'auth/invalid-email': COPY.invalidCredentials,
  'auth/user-disabled': COPY.invalidCredentials,
  'auth/too-many-requests': COPY.tooManyAttempts,
  'auth/network-request-failed': COPY.network,
};

const LOGIN_BFF_COPY: Readonly<Record<string, string>> = {
  RECENT_SIGN_IN_REQUIRED: COPY.signInAgain,
  UNAUTHORIZED: COPY.signInAgain,
  FORBIDDEN: COPY.wrongWorkspace,
  ORIGIN_MISMATCH: COPY.unverifiedRequest,
  TENANT_INACTIVE: COPY.inactiveWorkspace,
  RATE_LIMITED: COPY.tooManyAttempts,
  AUTH_UNAVAILABLE: COPY.unavailable,
  NETWORK_ERROR: COPY.network,
  TIMEOUT: COPY.network,
  GATEWAY_TIMEOUT: COPY.network,
};

// Sign-out has no credentials or workspace to talk about: only transport failures are meaningful,
// and reusing the login table would show "does not belong to this workspace" under a logout button.
const LOGOUT_BFF_COPY: Readonly<Record<string, string>> = {
  NETWORK_ERROR: COPY.network,
  TIMEOUT: COPY.network,
  GATEWAY_TIMEOUT: COPY.network,
};

/** Friendly copy for any failure of the sign-in flow (Firebase SDK or BFF). */
export function authErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return LOGIN_BFF_COPY[error.code] ?? COPY.generic;
  // FirebaseError is duck-typed: importing it would pull the SDK into this pure mapping.
  const code = (error as { code?: unknown } | null | undefined)?.code;
  if (typeof code === 'string') return FIREBASE_COPY[code] ?? COPY.generic;
  return COPY.generic;
}

/** True when the failure means the typed email/password are wrong (drives `aria-invalid`). */
export function isCredentialError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return typeof code === 'string' && FIREBASE_COPY[code] === COPY.invalidCredentials;
}

/** Friendly copy for a failed sign-out. */
export function logoutErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return LOGOUT_BFF_COPY[error.code] ?? COPY.generic;
  return COPY.generic;
}

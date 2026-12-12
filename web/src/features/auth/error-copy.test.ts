import { describe, expect, it } from 'vitest';
import { ApiError } from '../../shared/lib/api-client';
import { authErrorMessage, logoutErrorMessage } from './error-copy';

const api = (code: string, status = 400) =>
  new ApiError({ status, code, message: 'SERVER-WORDING' });
const firebase = (code: string) => Object.assign(new Error('Firebase: raw text'), { code });

describe('authErrorMessage', () => {
  it.each([
    ['auth/invalid-credential', /incorrect email or password/i],
    // Same copy as a wrong password: distinct copy would let anyone probe which emails exist.
    ['auth/user-not-found', /incorrect email or password/i],
    ['auth/wrong-password', /incorrect email or password/i],
    ['auth/user-disabled', /incorrect email or password/i],
    ['auth/too-many-requests', /too many attempts/i],
    ['auth/network-request-failed', /could not reach/i],
    ['auth/something-new', /something went wrong/i],
  ])('maps Firebase %s', (code, expected) => {
    expect(authErrorMessage(firebase(code))).toMatch(expected);
  });

  it.each([
    ['RECENT_SIGN_IN_REQUIRED', /sign in again/i],
    ['UNAUTHORIZED', /sign in again/i],
    ['ORIGIN_MISMATCH', /reload the page/i],
    ['AUTH_UNAVAILABLE', /temporarily unavailable/i],
    ['FORBIDDEN', /does not belong to this workspace/i],
    ['TENANT_INACTIVE', /not active/i],
    ['RATE_LIMITED', /too many attempts/i],
    ['NETWORK_ERROR', /could not reach/i],
    ['TIMEOUT', /could not reach/i],
    ['UPSTREAM_ERROR', /something went wrong/i],
    ['SOMETHING_UNKNOWN', /something went wrong/i],
  ])('maps BFF code %s', (code, expected) => {
    expect(authErrorMessage(api(code))).toMatch(expected);
  });

  it('never exposes server or SDK wording', () => {
    expect(authErrorMessage(api('UPSTREAM_ERROR'))).not.toContain('SERVER-WORDING');
    expect(authErrorMessage(firebase('auth/something-new'))).not.toContain('raw text');
  });

  it('falls back to the generic copy for non-errors', () => {
    expect(authErrorMessage('boom')).toMatch(/something went wrong/i);
    expect(authErrorMessage(undefined)).toMatch(/something went wrong/i);
  });
});

describe('logoutErrorMessage', () => {
  it.each([
    ['NETWORK_ERROR', /could not reach/i],
    ['TIMEOUT', /could not reach/i],
    ['GATEWAY_TIMEOUT', /could not reach/i],
    // Login-only meanings must not leak into sign-out copy.
    ['FORBIDDEN', /something went wrong/i],
    ['ORIGIN_MISMATCH', /something went wrong/i],
    ['UNAUTHORIZED', /something went wrong/i],
    ['SOMETHING_UNKNOWN', /something went wrong/i],
  ])('maps %s', (code, expected) => {
    expect(logoutErrorMessage(api(code))).toMatch(expected);
  });

  it('never exposes server wording and tolerates non-errors', () => {
    expect(logoutErrorMessage(api('FORBIDDEN'))).not.toContain('SERVER-WORDING');
    expect(logoutErrorMessage('boom')).toMatch(/something went wrong/i);
  });
});

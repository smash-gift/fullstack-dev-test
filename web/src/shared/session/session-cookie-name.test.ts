import { afterEach, describe, expect, it, vi } from 'vitest';
import { isSecureCookie, sessionCookieName } from './session-cookie-name';

afterEach(() => vi.unstubAllEnvs());

describe('isSecureCookie / sessionCookieName', () => {
  it('is plain `session` outside production by default', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('COOKIE_SECURE', '');
    expect(isSecureCookie()).toBe(false);
    expect(sessionCookieName()).toBe('session');
  });

  it('is `__Host-session` + Secure in production by default', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('COOKIE_SECURE', '');
    expect(isSecureCookie()).toBe(true);
    expect(sessionCookieName()).toBe('__Host-session');
  });

  it('COOKIE_SECURE=true forces Secure outside production', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('COOKIE_SECURE', 'true');
    expect(sessionCookieName()).toBe('__Host-session');
  });

  it('refuses COOKIE_SECURE=false in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('COOKIE_SECURE', 'false');
    expect(() => isSecureCookie()).toThrow(/not allowed when NODE_ENV=production/);
  });
});

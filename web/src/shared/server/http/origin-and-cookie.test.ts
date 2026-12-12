import { afterEach, describe, expect, it, vi } from 'vitest';
import { bffRequest } from '../testing/bff-test-kit';
import { assertSameOrigin } from './origin-guard';
import { isSecureCookie } from './session-cookie';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('assertSameOrigin behind a TLS-terminating proxy', () => {
  it('compares against the scheme the browser used (X-Forwarded-Proto) behind a trusted proxy', () => {
    vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
    const headers = { 'x-forwarded-proto': 'https', origin: 'https://acme.localhost:3000' };
    expect(() => {
      assertSameOrigin(bffRequest('/x', { headers }));
    }).not.toThrow();
  });

  it('ignores X-Forwarded-Proto when no proxy is trusted', () => {
    const headers = { 'x-forwarded-proto': 'https', origin: 'https://acme.localhost:3000' };
    expect(() => {
      assertSameOrigin(bffRequest('/x', { headers }));
    }).toThrow();
  });

  it('refuses a downgraded or mismatched scheme', () => {
    vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
    const headers = { 'x-forwarded-proto': 'https', origin: 'http://acme.localhost:3000' };
    expect(() => {
      assertSameOrigin(bffRequest('/x', { headers }));
    }).toThrow();
  });

  it('refuses a malformed Host', () => {
    expect(() => {
      assertSameOrigin(bffRequest('/x', { headers: { host: 'a b' } }));
    }).toThrow();
  });
});

describe('isSecureCookie', () => {
  it('refuses COOKIE_SECURE=false in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('COOKIE_SECURE', 'false');
    expect(() => isSecureCookie()).toThrow(/COOKIE_SECURE/);
  });

  it.each([
    ['production', undefined, true],
    ['development', undefined, false],
    ['development', 'true', true],
  ])('NODE_ENV=%s COOKIE_SECURE=%s -> %s', (env, flag, expected) => {
    vi.stubEnv('NODE_ENV', env);
    vi.stubEnv('COOKIE_SECURE', flag);
    expect(isSecureCookie()).toBe(expected);
  });
});

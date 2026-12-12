import { describe, expect, it, vi } from 'vitest';

// `server-only` throws outside a React Server Components build; here it is the guard under test
// elsewhere (the build), so neutralise it.
vi.mock('server-only', () => ({}));

const { getServerEnv, getTrustedProxyHops } = await import('./server-env');

describe('getServerEnv', () => {
  it('reads API_URL', () => {
    expect(getServerEnv({ API_URL: 'http://api:8080' }).API_URL).toBe('http://api:8080');
  });

  it('rejects a missing, malformed or non-http API_URL without echoing it', () => {
    expect(() => getServerEnv({})).toThrow(/API_URL/);
    expect(() => getServerEnv({ API_URL: 'ftp://secret-host' })).toThrow(/API_URL/);
    expect(() => getServerEnv({ API_URL: 'ftp://secret-host' })).not.toThrow(/secret-host/);
  });
});

describe('getTrustedProxyHops', () => {
  it('defaults to 0 and reads a valid count', () => {
    expect(getTrustedProxyHops({})).toBe(0);
    expect(getTrustedProxyHops({ TRUSTED_PROXY_HOPS: '' })).toBe(0);
    expect(getTrustedProxyHops({ TRUSTED_PROXY_HOPS: '2' })).toBe(2);
  });

  it.each(['abc', '-1', '1.5', '11'])('rejects %s', (value) => {
    expect(() => getTrustedProxyHops({ TRUSTED_PROXY_HOPS: value })).toThrow(/TRUSTED_PROXY_HOPS/);
  });
});

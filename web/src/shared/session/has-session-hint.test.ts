import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cookieJar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: () => Promise.resolve({ has: (name: string) => cookieJar.has(name) }),
}));

const { hasSessionHint } = await import('./has-session-hint');

beforeEach(() => {
  cookieJar.clear();
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('COOKIE_SECURE', '');
});
afterEach(() => vi.unstubAllEnvs());

describe('hasSessionHint', () => {
  it('is false without a session cookie', async () => {
    expect(await hasSessionHint()).toBe(false);
  });

  it('checks only the name the BFF would read (plain outside production)', async () => {
    cookieJar.set('session', 'x');
    expect(await hasSessionHint()).toBe(true);
    cookieJar.clear();
    cookieJar.set('__Host-session', 'x');
    expect(await hasSessionHint()).toBe(false);
  });

  it('checks only __Host-session when the BFF issues Secure cookies', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    cookieJar.set('session', 'x');
    expect(await hasSessionHint()).toBe(false);
    cookieJar.set('__Host-session', 'x');
    expect(await hasSessionHint()).toBe(true);
  });

  it('ignores unrelated cookies', async () => {
    cookieJar.set('theme', 'dark');
    expect(await hasSessionHint()).toBe(false);
  });
});

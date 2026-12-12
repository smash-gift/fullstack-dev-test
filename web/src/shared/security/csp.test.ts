import { describe, expect, it } from 'vitest';
import { buildCsp, generateNonce } from './csp';

const directive = (csp: string, name: string): string[] =>
  (csp.split('; ').find((d) => d.startsWith(`${name} `)) ?? '').split(' ').slice(1);

describe('buildCsp', () => {
  it('is strict in production: nonce + strict-dynamic, no unsafe-*', () => {
    const csp = buildCsp({ nonce: 'abc', isDev: false, isProduction: true });
    expect(directive(csp, 'default-src')).toEqual(["'self'"]);
    expect(directive(csp, 'script-src')).toEqual(["'self'", "'nonce-abc'", "'strict-dynamic'"]);
    expect(directive(csp, 'style-src')).toEqual(["'self'", "'nonce-abc'"]);
    expect(directive(csp, 'frame-ancestors')).toEqual(["'none'"]);
    expect(directive(csp, 'object-src')).toEqual(["'none'"]);
    expect(csp).not.toContain('unsafe');
  });

  it('relaxes only script eval and inline styles in development', () => {
    const csp = buildCsp({ nonce: 'abc', isDev: true });
    expect(directive(csp, 'script-src')).toContain("'unsafe-eval'");
    expect(directive(csp, 'style-src')).toContain("'unsafe-inline'");
  });

  it('adds only the origin of the Firebase Auth emulator when one is configured', () => {
    const csp = buildCsp({
      nonce: 'abc',
      isDev: true,
      authEmulatorUrl: 'http://127.0.0.1:9099/identitytoolkit/path',
    });
    expect(directive(csp, 'connect-src')).toEqual(["'self'", 'http://127.0.0.1:9099']);
  });

  it('allows exactly the two Firebase Auth hosts when no emulator is configured', () => {
    for (const authEmulatorUrl of ['', undefined]) {
      expect(
        directive(buildCsp({ nonce: 'abc', isDev: false, authEmulatorUrl }), 'connect-src'),
      ).toEqual([
        "'self'",
        'https://identitytoolkit.googleapis.com',
        'https://securetoken.googleapis.com',
      ]);
    }
  });

  it('ignores a malformed emulator URL without opening anything (fail closed)', () => {
    expect(
      directive(
        buildCsp({ nonce: 'abc', isDev: true, authEmulatorUrl: 'not a url' }),
        'connect-src',
      ),
    ).toEqual(["'self'"]);
  });

  it('ignores the emulator URL in production and uses the real Firebase hosts', () => {
    const csp = buildCsp({
      nonce: 'abc',
      isDev: false,
      isProduction: true,
      authEmulatorUrl: 'http://127.0.0.1:9099',
    });
    expect(directive(csp, 'connect-src')).toEqual([
      "'self'",
      'https://identitytoolkit.googleapis.com',
      'https://securetoken.googleapis.com',
    ]);
    expect(csp).not.toContain('127.0.0.1');
  });

  it('honours the emulator URL in production only with the explicit opt-in (local Docker demo)', () => {
    const csp = buildCsp({
      nonce: 'abc',
      isDev: false,
      isProduction: true,
      allowEmulatorInProduction: true,
      authEmulatorUrl: 'http://127.0.0.1:9099/some/path',
    });
    expect(directive(csp, 'connect-src')).toEqual(["'self'", 'http://127.0.0.1:9099']);
  });

  it('keeps the real Firebase hosts when the opt-in is set but no emulator URL is', () => {
    const csp = buildCsp({
      nonce: 'abc',
      isDev: false,
      isProduction: true,
      allowEmulatorInProduction: true,
    });
    expect(directive(csp, 'connect-src')).toContain('https://identitytoolkit.googleapis.com');
  });
});

describe('generateNonce', () => {
  it('is base64 of 16 bytes and differs per call', () => {
    const a = generateNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(generateNonce()).not.toBe(a);
  });
});

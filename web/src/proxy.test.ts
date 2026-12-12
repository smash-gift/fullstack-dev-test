import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { proxy } from './proxy';

describe('proxy', () => {
  it('sets a nonce CSP on the response and forwards the nonce to the app', () => {
    const response = proxy(new NextRequest('http://acme.localhost:3000/'));
    const csp = response.headers.get('content-security-policy') ?? '';
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    expect(response.headers.get('x-middleware-request-x-nonce')).toBe(nonce);
    expect(response.headers.get('x-middleware-request-content-security-policy')).toBe(csp);
  });

  it('uses a different nonce for every request', () => {
    const nonceOf = (): string | undefined =>
      /'nonce-([^']+)'/.exec(
        proxy(new NextRequest('http://acme.localhost:3000/')).headers.get(
          'content-security-policy',
        ) ?? '',
      )?.[1];
    expect(nonceOf()).not.toBe(nonceOf());
  });
});

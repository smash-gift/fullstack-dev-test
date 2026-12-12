import { describe, expect, it } from 'vitest';
import { tenantSlugFromForwardedHost } from './forwarded-host.js';

describe('tenantSlugFromForwardedHost', () => {
  it.each([
    ['acme.localhost:3000', 'acme'],
    ['Acme.Example.com', 'acme'],
    ['acme.localhost, proxy.internal', 'acme'],
    ['acme', 'acme'],
    ['', undefined],
    [undefined, undefined],
    ['.localhost', undefined],
  ])('%s -> %s', (input, expected) => {
    expect(tenantSlugFromForwardedHost(input)).toBe(expected);
  });
});

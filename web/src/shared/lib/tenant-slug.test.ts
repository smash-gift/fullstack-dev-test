import { describe, expect, it } from 'vitest';
import { tenantSlugFromHost } from './tenant-slug';

describe('tenantSlugFromHost', () => {
  it.each([
    ['acme.localhost:3000', 'acme'],
    ['globex.localhost', 'globex'],
    ['ACME.example.com', 'acme'],
    ['acme.app.example.com:443', 'acme'],
  ])('takes the first label of %s', (host, slug) => {
    expect(tenantSlugFromHost(host)).toBe(slug);
  });

  it.each([
    ['localhost:3000'],
    ['localhost'],
    ['127.0.0.1:3000'],
    ['[::1]:3000'],
    [''],
    [null],
    [undefined],
    ['example.com'],
    ['www.example.com'],
    ['www.localhost'],
    ['app.io:8080'],
    ['-bad.example.com'],
    ['a_b.example.com'],
    [`${'a'.repeat(64)}.example.com`],
  ])('returns undefined for %s', (host) => {
    expect(tenantSlugFromHost(host)).toBeUndefined();
  });
});

import { describe, expect, it } from 'vitest';
import { TenantId } from './tenant-id.js';

const SENTINEL = 'SECRET-xyz';

describe('TenantId', () => {
  it.each(['acme', 'a', 'tenant-1', '0-9', 'a'.repeat(40)])('accepts %s', (v) => {
    const r = TenantId.create(v);
    expect(r.ok && r.value.value).toBe(v);
  });

  it.each([
    ['path traversal', '../x'],
    ['slash', 'a/b'],
    ['uppercase', 'Acme'],
    ['empty', ''],
    ['41 chars', 'a'.repeat(41)],
    ['space', 'a b'],
    ['underscore', 'a_b'],
    ['newline suffix', 'abc\n'],
    ['non-string number', 42],
    ['null', null],
    ['object', { value: 'acme' }],
  ])('rejects %s', (_name, input) => {
    const r = TenantId.create(input);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe('validation');
      expect(r.error.field).toBe('tenantId');
    }
  });

  it('does not echo the rejected input in the error', () => {
    const r = TenantId.create(`${SENTINEL}/x`);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(JSON.stringify(r.error)).not.toContain(SENTINEL);
  });

  it('compares by value', () => {
    const a = TenantId.create('acme');
    const b = TenantId.create('acme');
    const c = TenantId.create('other');
    if (!a.ok || !b.ok || !c.ok) throw new Error('setup');
    expect(a.value.equals(b.value)).toBe(true);
    expect(a.value.equals(c.value)).toBe(false);
  });

  it('is immutable', () => {
    const a = TenantId.create('acme');
    if (!a.ok) throw new Error('setup');
    expect(Object.isFrozen(a.value)).toBe(true);
  });
});

describe('TenantId branding', () => {
  it('does not accept a structurally-shaped fake at compile time', () => {
    const fake = { value: 'a/b', equals: () => true };
    /* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment -- the lint rule flags the very misuse this proves the compiler rejects */
    // @ts-expect-error a plain object is not a TenantId: the private brand makes it nominal
    const asTenantId: TenantId = fake;
    /* eslint-enable @typescript-eslint/no-unsafe-class-instance-assignment */
    expect(asTenantId.value).toBe('a/b');
  });
});

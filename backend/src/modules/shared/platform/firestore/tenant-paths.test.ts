import { describe, expect, it } from 'vitest';
import { TenantId } from '../../kernel/index.js';
import { tenantCollectionPath, tenantDocPath, tenantDocumentPath } from './tenant-paths.js';

const tenant = (value: string): TenantId => {
  const created = TenantId.create(value);
  if (!created.ok) throw new Error('fixture tenant id is invalid');
  return created.value;
};

describe('tenant path building', () => {
  it('builds the tenant root document path', () => {
    expect(tenantDocPath(tenant('acme-1'))).toBe('tenants/acme-1');
  });

  it('builds collection paths under the tenant', () => {
    expect(tenantCollectionPath(tenant('acme-1'), 'suggestions')).toBe(
      'tenants/acme-1/suggestions',
    );
  });

  it.each(['usage_counters', 'history-2026', 'Config'])('accepts the segment %j', (name) => {
    expect(tenantCollectionPath(tenant('a'), name)).toBe(`tenants/a/${name}`);
  });

  // A collection name that could add or remove a segment would let a repository leave its tenant.
  it.each([
    '',
    ' ',
    'a/b',
    '/a',
    'a/',
    '..',
    '../other',
    '.',
    'a.b',
    'a b',
    'a\nb',
    '__reserved__',
    '-lead',
    'x'.repeat(65),
  ])('rejects the collection name %j', (name) => {
    expect(() => tenantCollectionPath(tenant('a'), name)).toThrow(/collection name/);
  });

  it('never lets a name change the tenant segment', () => {
    const path = tenantCollectionPath(tenant('a'), 'items');
    expect(path.split('/')).toEqual(['tenants', 'a', 'items']);
  });

  it('re-validates the tenant id even if a structurally-shaped fake gets past the types', () => {
    const fake = { value: 'x/y' } as unknown as TenantId;
    expect(() => tenantDocPath(fake)).toThrow(/tenant id/);
    expect(() => tenantCollectionPath(fake, 'items')).toThrow(/tenant id/);
  });

  it('is not fooled by a getter that is valid on the check and malicious on use', () => {
    let reads = 0;
    const fake = {
      get value() {
        reads += 1;
        return reads === 1 ? 'ok-tenant' : 'a/../b';
      },
    } as unknown as TenantId;

    expect(() => tenantDocPath(fake)).toThrow(/tenant id/);
    // Even a lookalike with a perfectly valid value is refused: only real TenantIds pass.
    expect(() => tenantDocPath({ value: 'fine' } as unknown as TenantId)).toThrow(/tenant id/);
  });
});

describe('document path building', () => {
  it('builds tenants/{id}/{collection}/{docId}', () => {
    expect(tenantDocumentPath(tenant('acme'), 'usage', '2026-12')).toBe(
      'tenants/acme/usage/2026-12',
    );
  });

  it.each(['abc', 'A1_b-c', '2026-12', 'x'.repeat(200), 'a.b', '���'])(
    'accepts the document id %j',
    (id) => {
      expect(tenantDocumentPath(tenant('a'), 'usage', id)).toBe(`tenants/a/usage/${id}`);
    },
  );

  // An id that adds or drops a segment, or hits a reserved form, would leave the collection.
  it.each([
    '',
    '.',
    '..',
    'a/b',
    '/',
    '../x',
    '__name__',
    '__x__',
    'a\nb',
    'a\u0000b',
    'x'.repeat(1501),
    '�'.repeat(751),
  ])('rejects the document id %j', (id) => {
    expect(() => tenantDocumentPath(tenant('a'), 'usage', id)).toThrow(/document id/);
  });

  it('still validates the collection name', () => {
    expect(() => tenantDocumentPath(tenant('a'), 'a/b', 'x')).toThrow(/collection name/);
  });
});

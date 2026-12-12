import { describe, expect, it } from 'vitest';
import { TenantId } from '../../shared/kernel/index.js';
import { InMemoryTenantRepository } from '../adapters/out/testing/in-memory-tenant-repository.js';
import { aTenant, unwrap, unwrapErr } from '../domain/testing/index.js';
import { GetTenant } from './get-tenant.js';

const acme = unwrap(TenantId.create('acme'));

describe('GetTenant', () => {
  it('returns the stored tenant', async () => {
    const repo = new InMemoryTenantRepository();
    await repo.save(aTenant());
    const tenant = unwrap(await new GetTenant(repo).execute(acme));
    expect(tenant.id.equals(acme)).toBe(true);
    expect(tenant.name).toBe('Acme Gifts');
  });

  it('returns tenant-not-found for an unknown id', async () => {
    const result = await new GetTenant(new InMemoryTenantRepository()).execute(acme);
    expect(unwrapErr(result)).toEqual({ code: 'tenant-not-found' });
  });

  it('surfaces a corrupt record distinctly from not-found', async () => {
    const repo = new InMemoryTenantRepository();
    repo.putRaw('acme', { name: 'Acme', status: 'active' });
    const error = unwrapErr(await new GetTenant(repo).execute(acme));
    expect(error.code).toBe('tenant-record-invalid');
  });

  it('lets an infrastructure fault reject instead of hiding it', async () => {
    const broken = {
      findById: () => Promise.reject(new Error('firestore down')),
      save: () => Promise.resolve(),
    };
    await expect(new GetTenant(broken).execute(acme)).rejects.toThrow('firestore down');
  });
});

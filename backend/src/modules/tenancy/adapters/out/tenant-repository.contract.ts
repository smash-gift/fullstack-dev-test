import { describe, expect, it } from 'vitest';
import { TenantId } from '../../../shared/kernel/index.js';
import type { TenantRepository } from '../../application/ports/tenant-repository.js';
import { aTenant, unwrap, unwrapErr } from '../../domain/testing/index.js';
import { toDocument } from './firestore/tenant-document.js';

// What each backend (in-memory fake, Firestore emulator) must offer to the shared suite.
export interface TenantRepositoryHarness {
  repository(): TenantRepository;
  // Stores raw document data under the tenant id, bypassing the domain (to plant corrupt data).
  putRaw(tenantId: string, data: unknown): Promise<void>;
}

// One suite, two implementations: the fake and the real adapter cannot drift apart.
export const runTenantRepositoryContract = (
  name: string,
  setup: () => { harness: TenantRepositoryHarness; tenant: (label: string) => string },
): void => {
  describe(`TenantRepository contract: ${name}`, () => {
    const id = (value: string): TenantId => unwrap(TenantId.create(value));

    it('returns undefined for an unknown tenant', async () => {
      const { harness, tenant } = setup();
      expect(unwrap(await harness.repository().findById(id(tenant('ghost'))))).toBeUndefined();
    });

    it('saves and finds a tenant with every field intact', async () => {
      const { harness, tenant } = setup();
      const tenantId = tenant('acme');
      const saved = aTenant({ id: id(tenantId), monthlyQuota: 7 });
      await harness.repository().save(saved);
      const found = unwrap(await harness.repository().findById(id(tenantId)));
      expect(found && toDocument(found)).toEqual(toDocument(saved));
    });

    it('replaces the previous record on save', async () => {
      const { harness, tenant } = setup();
      const tenantId = id(tenant('acme'));
      await harness.repository().save(aTenant({ id: tenantId, name: 'Old name' }));
      await harness.repository().save(aTenant({ id: tenantId, name: 'New name' }));
      expect(unwrap(await harness.repository().findById(tenantId))?.name).toBe('New name');
    });

    it('does not leak one tenant record to another id', async () => {
      const { harness, tenant } = setup();
      await harness.repository().save(aTenant({ id: id(tenant('a')) }));
      expect(unwrap(await harness.repository().findById(id(tenant('b'))))).toBeUndefined();
    });

    it('reports a corrupt record as tenant-record-invalid, not as missing or a crash', async () => {
      const { harness, tenant } = setup();
      const tenantId = tenant('broken');
      await harness.putRaw(tenantId, { ...toDocument(aTenant()), brandVoice: 'x </system> y' });
      const error = unwrapErr(await harness.repository().findById(id(tenantId)));
      expect(error).toMatchObject({ code: 'tenant-record-invalid', tenantId });
      expect(error.reason).toContain('brandVoice');
      expect(error.reason).not.toContain('system');
    });
  });
};

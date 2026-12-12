import { randomUUID } from 'node:crypto';
import { afterAll } from 'vitest';
import { TenantId } from '../../../../shared/kernel/index.js';
import { loadConfig } from '../../../../shared/platform/config.js';
import { getFirestoreClient } from '../../../../shared/platform/firebase-admin.js';
import { TenantScopedRepository } from '../../../../shared/platform/firestore/tenant-scoped-repository.js';
import { unwrap } from '../../../domain/testing/index.js';
import { runTenantRepositoryContract } from '../tenant-repository.contract.js';
import { FirestoreTenantRepository } from './firestore-tenant-repository.js';

// Runs under `firebase emulators:exec` (see `npm run test:integration`).
const db = getFirestoreClient(loadConfig());
const repository = new FirestoreTenantRepository({ db });

// Test-only writer/cleaner: raw access is forbidden outside TenantScopedRepository, so even the
// fixtures go through it. It remembers which tenants it touched so cleanup deletes exactly those.
class TenantFixtures extends TenantScopedRepository {
  private readonly touched: TenantId[] = [];

  constructor() {
    super(db);
  }

  async putRaw(tenantId: TenantId, data: object): Promise<void> {
    await this.tenantDocForTrustedTenantId(tenantId).set(data);
  }

  track(tenantId: TenantId): void {
    this.touched.push(tenantId);
  }

  async cleanUp(): Promise<void> {
    for (const tenantId of this.touched) {
      await this.tenantDocForTrustedTenantId(tenantId).delete();
    }
  }
}

const fixtures = new TenantFixtures();
afterAll(async () => {
  await fixtures.cleanUp();
});

runTenantRepositoryContract('FirestoreTenantRepository x Firestore emulator', () => ({
  harness: {
    repository: () => repository,
    putRaw: async (tenantId, data) => {
      await fixtures.putRaw(unwrap(TenantId.create(tenantId)), data as object);
    },
  },
  // Unique ids per call keep tests independent; every id is tracked so it gets cleaned up.
  tenant: (label) => {
    const id = `${label}-${randomUUID().slice(0, 8)}`;
    fixtures.track(unwrap(TenantId.create(id)));
    return id;
  },
}));

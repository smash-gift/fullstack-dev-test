import { randomUUID } from 'node:crypto';
import { afterAll } from 'vitest';
import { TenantId } from '../../../../shared/kernel/index.js';
import { loadConfig } from '../../../../shared/platform/config.js';
import { getFirestoreClient } from '../../../../shared/platform/firebase-admin.js';
import { TenantScopedRepository } from '../../../../shared/platform/firestore/tenant-scoped-repository.js';
import { unwrap } from '../../../domain/testing.js';
import { DefaultFallbackProvider } from '../default-fallback/default-fallback-provider.js';
import { runFallbackProviderContract } from './fallback-provider.contract.js';
import { FirestoreTemplateStore, TEMPLATES_COLLECTION } from './firestore-template-store.js';
import { TenantFallbackProvider } from './tenant-fallback-provider.js';

// Runs under `firebase emulators:exec` (see `npm run test:integration`).
const db = getFirestoreClient(loadConfig());
const provider = new TenantFallbackProvider({
  store: new FirestoreTemplateStore({ db }),
  defaults: new DefaultFallbackProvider(),
  logger: { warn: () => undefined },
});

// Test-only writer: raw access is forbidden outside TenantScopedRepository, so even the fixtures
// go through it. It remembers what it wrote so cleanup deletes exactly that.
class TemplateFixtures extends TenantScopedRepository {
  private readonly written: { tenantId: TenantId; templateId: string }[] = [];

  constructor() {
    super(db);
  }

  async put(tenantId: TenantId, templateId: string, data: object): Promise<void> {
    await this.docRefForTrustedTenantId(tenantId, TEMPLATES_COLLECTION, templateId).set(data);
    this.written.push({ tenantId, templateId });
  }

  async cleanUp(): Promise<void> {
    for (const { tenantId, templateId } of this.written) {
      await this.docRefForTrustedTenantId(tenantId, TEMPLATES_COLLECTION, templateId).delete();
    }
  }
}

const fixtures = new TemplateFixtures();
afterAll(async () => {
  await fixtures.cleanUp();
});

runFallbackProviderContract('TenantFallbackProvider x Firestore emulator', () => ({
  harness: {
    provider: () => provider,
    put: async (tenantId, templateId, data) => {
      await fixtures.put(unwrap(TenantId.create(tenantId)), templateId, data as object);
    },
  },
  // Unique tenant ids per call keep tests independent of what others left behind.
  tenant: (label) => `${label}-${randomUUID().slice(0, 8)}`,
}));

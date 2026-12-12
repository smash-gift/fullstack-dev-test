import { randomUUID } from 'node:crypto';
import { runTenantRepositoryContract } from '../tenant-repository.contract.js';
import { InMemoryTenantRepository } from './in-memory-tenant-repository.js';

runTenantRepositoryContract('InMemoryTenantRepository', () => {
  const repository = new InMemoryTenantRepository();
  return {
    harness: {
      repository: () => repository,
      putRaw: (tenantId, data) => {
        repository.putRaw(tenantId, data);
        return Promise.resolve();
      },
    },
    tenant: (label) => `${label}-${randomUUID().slice(0, 8)}`,
  };
});

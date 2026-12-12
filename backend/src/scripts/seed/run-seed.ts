import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { preflightDemoUsers, upsertDemoUser } from './demo-user-seeder.js';
import { TENANT_SEEDS } from './seed-data.js';
import type { TenantSeed } from './seed-data.js';
import { TenantSeedRepository } from './tenant-seed-repository.js';

export interface SeedDeps {
  readonly db: Firestore;
  readonly auth: Auth;
  readonly demoPassword: string;
  readonly tenants?: readonly TenantSeed[];
}

// Idempotent: every write targets a deterministic id, so running it N times equals running it once.
export const runSeed = async (deps: SeedDeps): Promise<void> => {
  const repository = new TenantSeedRepository({ db: deps.db });
  const tenants = deps.tenants ?? TENANT_SEEDS;
  // Auth conflicts surface before Firestore is touched, so a failure never leaves half the data.
  await preflightDemoUsers(deps.auth, tenants);
  for (const tenant of tenants) {
    await repository.upsert(tenant);
    await upsertDemoUser(deps.auth, tenant, deps.demoPassword);
  }
};

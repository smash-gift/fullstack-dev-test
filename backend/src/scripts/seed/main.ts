import { loadConfig } from '../../modules/shared/platform/config.js';
import {
  closeFirebaseClients,
  getAuthClient,
  getFirestoreClient,
} from '../../modules/shared/platform/firebase-admin.js';
import { assertEmulatorOnly, loadSeedConfig } from './seed-config.js';
import { runSeed } from './run-seed.js';
import { TENANT_SEEDS } from './seed-data.js';

// Entry point: `npm run seed`. The emulators must be running. The guard below (not loadConfig,
// which would accept a real project outside production) refuses anything that is not a demo-
// project with both emulator hosts, because the seed plants known-password users.
// Logs tenant ids only, never the password.
try {
  assertEmulatorOnly();
  const config = loadConfig();
  const { demoPassword } = loadSeedConfig();
  await runSeed({ db: getFirestoreClient(config), auth: getAuthClient(config), demoPassword });
  process.stdout.write(`Seeded tenants: ${TENANT_SEEDS.map((t) => t.id).join(', ')}\n`);
} catch (error) {
  process.stderr.write(
    `Seed failed: ${error instanceof Error ? error.message : 'unknown error'}\n`,
  );
  process.exitCode = 1;
} finally {
  // Open gRPC channels would keep the process alive after the seed finished.
  await closeFirebaseClients();
}

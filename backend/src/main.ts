import { buildApp } from './app.js';
import { createShutdown } from './composition/shutdown.js';
import { createContainer } from './composition/container.js';
import { ReadinessState } from './modules/health/index.js';
import { ConfigError, loadConfig } from './modules/shared/platform/config.js';

// Invalid env stops here, before anything listens. Only key names are printed (never values).
let config;
try {
  config = loadConfig();
} catch (error) {
  if (error instanceof ConfigError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}

const readiness = new ReadinessState();

// One container per process: it owns the single Redis client and the single SuggestMessages
// (whose single-flight state must not be duplicated). It is built inside buildApp because the
// adapters log through the app's logger; its probes and closables (Redis quit, Firebase delete)
// are merged into readiness and app.close().
const app = await buildApp({
  config,
  readiness,
  container: (log) => createContainer(config, log),
});

const shutdown = createShutdown({
  app,
  readiness,
  drainMs: config.SHUTDOWN_DRAIN_MS,
  timeoutMs: config.SHUTDOWN_TIMEOUT_MS,
  exit: (code) => process.exit(code),
  log: {
    info: (message) => {
      app.log.info(message);
    },
    error: (message) => {
      app.log.error(message);
    },
  },
});
process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  shutdown('SIGINT');
});

try {
  await app.listen({ host: config.HOST, port: config.PORT });
} catch (error) {
  // e.g. EADDRINUSE: one structured fatal line (with replicaId) instead of a raw stack dump.
  app.log.fatal({ err: error }, 'failed to start');
  process.exit(1);
}

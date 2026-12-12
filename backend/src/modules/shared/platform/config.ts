import os from 'node:os';
import { z } from 'zod';

// Single source of truth for runtime configuration. Everything is validated once at boot so a
// bad deploy fails immediately instead of at the first request that happens to need the value.
const blankAsAbsent = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim() || undefined : value),
  z.string().min(1).optional(),
);

const configSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    HOST: z.string().min(1).default('0.0.0.0'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    // In Docker every replica gets its own container hostname, which is exactly the identity we
    // want in logs and in /health/live to see load balancing across replicas.
    REPLICA_ID: z
      .string()
      .min(1)
      .default(() => os.hostname()),
    // Optional on purpose: the app must boot and serve health without an LLM key; the LLM adapter
    // decides what to do (fallback) when it is absent.
    // Blank counts as absent: docker compose `${GEMINI_API_KEY:-}` and a copied .env.example both
    // produce "", which must not crash the boot.
    GEMINI_API_KEY: z.preprocess(
      (value) => (typeof value === 'string' ? value.trim() || undefined : value),
      z.string().min(1).optional(),
    ),
    // A Flash model on purpose (latency within the 4 s attempt, cost). The Gemini adapter turns
    // thinking off (budget 0) only for model names containing "flash"; other models keep their
    // default thinking, which is slower and bills extra output tokens.
    GEMINI_MODEL: z.string().min(1).default('gemini-2.5-flash'),
    LLM_PROVIDER: z.enum(['gemini']).default('gemini'),
    // Redis only backs the suggestion cache and the usage quota, both fail-open, so a wrong or
    // unreachable URL degrades to "no cache, no quota" instead of blocking the boot. The default
    // targets a local Redis (docker compose overrides it with the service name). The URL may
    // carry a password: it is never logged.
    // Only the scheme is checked: a bare host:port or an http URL would otherwise be accepted and
    // fail later, at the first command, as a silently "down" Redis. Blank counts as absent.
    REDIS_URL: z.preprocess(
      (value) => (typeof value === 'string' ? value.trim() || undefined : value),
      z
        .string()
        .regex(/^rediss?:\/\//)
        .default('redis://127.0.0.1:6379'),
    ),
    // Firebase project ids are 6 to 30 characters: lowercase letters, digits and hyphens, starting
    // with a letter and not ending with a hyphen. A `demo-` id is the Firebase convention for
    // "emulator only": the emulators accept it and the CLI warns on real use, but the Admin SDK
    // itself does NOT refuse network calls, so the coupling below is what keeps it offline.
    FIREBASE_PROJECT_ID: z
      .string()
      .regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/)
      .default('demo-smash'),
    // Read by firebase-admin itself (it also checks them in the environment); declared here only so
    // they can be validated against the project id and NODE_ENV. Blank counts as absent.
    FIRESTORE_EMULATOR_HOST: blankAsAbsent,
    FIREBASE_AUTH_EMULATOR_HOST: blankAsAbsent,
    // Which peers may set X-Forwarded-For (Fastify `trustProxy`). The API is only reached from
    // Traefik/the BFF on the internal network, so the default trusts loopback and private ranges
    // only: a client on any other address cannot spoof its IP to dodge the per-IP rate limit.
    // Alternatives: a CIDR/address list ("10.0.0.0/8,172.16.0.0/12") or a plain integer hop count
    // ("2" = trust the last two proxies). Never "true": that trusts every sender. Blank = default.
    TRUST_PROXY: z.preprocess(
      (value) => (typeof value === 'string' ? value.trim() || undefined : value),
      z
        .string()
        .min(1)
        .default('loopback,uniquelocal')
        .transform((value) => (/^\d+$/.test(value) ? Number(value) : value)),
    ),
    // Graceful shutdown: after SIGTERM readiness returns 503 and the server keeps accepting for
    // SHUTDOWN_DRAIN_MS so the load balancer notices (keep it above Traefik's health interval,
    // 2 s); then SHUTDOWN_TIMEOUT_MS bounds app.close() before a forced exit 1. Defaults (3 s +
    // 5 s) fit Docker's default 10 s stop grace; raise stop_grace_period if you raise these.
    SHUTDOWN_DRAIN_MS: z.coerce.number().int().min(0).max(60_000).default(3000),
    SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1).max(120_000).default(5000),
  })
  .superRefine((env, ctx) => {
    const fail = (key: string, message: string) => {
      ctx.addIssue({ code: 'custom', path: [key], message });
    };
    const hosts = {
      FIRESTORE_EMULATOR_HOST: env.FIRESTORE_EMULATOR_HOST,
      FIREBASE_AUTH_EMULATOR_HOST: env.FIREBASE_AUTH_EMULATOR_HOST,
    };
    const anyEmulator = Object.values(hosts).some((host) => host !== undefined);
    const isDemo = env.FIREBASE_PROJECT_ID.startsWith('demo-');

    if (env.NODE_ENV === 'production') {
      // The Auth emulator accepts unsigned tokens: one stray variable would let anyone sign in.
      for (const [key, host] of Object.entries(hosts)) {
        if (host !== undefined) fail(key, 'emulators are not allowed in production');
      }
    }
    if (anyEmulator && !isDemo) {
      // Emulator in front of a real project id: dev data mistaken for production data.
      fail('FIREBASE_PROJECT_ID', 'must start with demo- when an emulator host is set');
    }
    if (isDemo) {
      // Without the emulator the SDK would call the real Google endpoints for a project that does
      // not exist (and, with ADC present, with real credentials).
      for (const [key, host] of Object.entries(hosts)) {
        if (host === undefined) fail(key, 'is required for a demo- project');
      }
    }
  });

export type AppConfig = z.infer<typeof configSchema>;

export class ConfigError extends Error {
  constructor(readonly invalidKeys: readonly string[]) {
    super(
      `Invalid environment configuration. Check these variables: ${invalidKeys.join(', ')}. ` +
        'See .env.example for the expected keys.',
    );
    this.name = 'ConfigError';
  }
}

/**
 * Parses and validates the environment. Pure (env is a parameter) so tests never touch
 * process.env. The error lists key names only: values may be secrets and must not reach logs.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    const keys = new Set(parsed.error.issues.map((issue) => String(issue.path[0] ?? '(root)')));
    throw new ConfigError([...keys]);
  }
  return parsed.data;
}

import { z } from "zod";

const optionalString = z.string().trim().optional().transform((v) => v || undefined);

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),

  LLM_PROVIDER: z.enum(["openai", "fake"]).default("openai"),
  OPENAI_API_KEY: optionalString,
  OPENAI_MODEL: z.string().trim().default("gpt-6-luna"),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(8_000),
  LLM_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(1),
  LLM_TOTAL_BUDGET_MS: z.coerce.number().int().positive().max(18_000).default(15_000),

  REDIS_URL: optionalString,
  CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(60 * 60 * 24),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),

  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

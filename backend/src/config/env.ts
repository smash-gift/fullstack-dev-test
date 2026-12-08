import { z } from "zod";

const positiveInt = z.coerce.number().int().positive();

const optionalSecret = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : undefined));

export const EnvSchema = z
  .object({
    GEMINI_API_KEY: optionalSecret,
    LLM_PROVIDER: z.enum(["gemini", "fake"]).default("gemini"),
    LLM_MODEL: z.string().trim().min(1).default("gemini-3.5-flash-lite"),
    LLM_TIMEOUT_MS: positiveInt.default(4000),
    REQUEST_DEADLINE_MS: positiveInt.default(8000),
    // Required with no default: config fails fast without Redis (SPEC §10). Compose sets redis://redis:6379.
    REDIS_URL: z.url({ protocol: /^rediss?$/ }),
    RATE_LIMIT_PER_MINUTE: positiveInt.default(10),
    POOL_SIZE: positiveInt.default(9),
    POOL_TTL_SECONDS: positiveInt.default(604800),
    APP_ENV: z.enum(["production", "development", "test"]).default("production"),
    PORT: positiveInt.max(65535).default(4000),
  })
  .refine((env) => env.LLM_PROVIDER !== "fake" || env.APP_ENV === "test", {
    path: ["LLM_PROVIDER"],
    message: 'LLM_PROVIDER "fake" is only allowed when APP_ENV is "test"',
  });

export type Env = z.infer<typeof EnvSchema>;

/** Validates the environment and throws a readable error that names the variables but never their values. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = EnvSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `${issue.path.join(".")}: ${issue.message}`,
    );
    throw new Error(`Invalid environment configuration:\n- ${problems.join("\n- ")}`);
  }
  return result.data;
}

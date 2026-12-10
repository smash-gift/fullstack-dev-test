import { z } from "zod";

const envSchema = z.object({
  // Optional: without a key the app still runs and answers every request with fallback suggestions.
  // An empty value (as Docker Compose passes an unset variable) counts as no key.
  OPENAI_API_KEY: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined),
  OPENAI_MODEL: z.string().min(1).default("gpt-4o-mini"),
  INTERNAL_API_KEY: z.string().min(16, "INTERNAL_API_KEY must be at least 16 characters"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  HOST: z.string().min(1).default("127.0.0.1"),
});

export type Config = {
  /** Undefined when no key is configured. */
  openAiApiKey: string | undefined;
  openAiModel: string;
  internalApiKey: string;
  port: number;
  host: string;
};

/** Reads and validates the environment. Throws with every problem listed, so boot fails fast. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  const { OPENAI_API_KEY, OPENAI_MODEL, INTERNAL_API_KEY, PORT, HOST } = result.data;
  return {
    openAiApiKey: OPENAI_API_KEY,
    openAiModel: OPENAI_MODEL,
    internalApiKey: INTERNAL_API_KEY,
    port: PORT,
    host: HOST,
  };
}

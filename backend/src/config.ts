import { z } from "zod";

const envSchema = z.object({
  OPENAI_API_KEY: z.string().min(1, "OPENAI_API_KEY is required"),
  OPENAI_MODEL: z.string().min(1).default("gpt-4o-mini"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  HOST: z.string().min(1).default("127.0.0.1"),
});

export type Config = {
  openAiApiKey: string;
  openAiModel: string;
  port: number;
  host: string;
};

/** Reads and validates the environment. Throws with every problem listed, so boot fails fast. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  const { OPENAI_API_KEY, OPENAI_MODEL, PORT, HOST } = result.data;
  return { openAiApiKey: OPENAI_API_KEY, openAiModel: OPENAI_MODEL, port: PORT, host: HOST };
}

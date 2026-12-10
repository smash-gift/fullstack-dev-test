import "server-only";
import { z } from "zod";

const envSchema = z.object({
  BACKEND_URL: z.url(),
});

export type ServerEnv = { backendUrl: string };

/** Reads and validates server-only env vars. Throws with every problem listed. */
export function loadServerEnv(env: NodeJS.ProcessEnv = process.env): ServerEnv {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return { backendUrl: result.data.BACKEND_URL.replace(/\/+$/, "") };
}

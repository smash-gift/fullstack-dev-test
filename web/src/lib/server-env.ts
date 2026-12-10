import "server-only";
import { z } from "zod";

const envSchema = z.object({
  BACKEND_URL: z.url(),
  INTERNAL_API_KEY: z.string().min(16, "INTERNAL_API_KEY must be at least 16 characters"),
  TRUST_PROXY_HEADERS: z.stringbool().default(false),
});

export type ServerEnv = {
  backendUrl: string;
  internalApiKey: string;
  /** Trust `x-forwarded-for` only behind an edge proxy that overwrites it. */
  trustProxyHeaders: boolean;
};

/** Reads and validates server-only env vars. Throws with every problem listed. */
export function loadServerEnv(env: NodeJS.ProcessEnv = process.env): ServerEnv {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return {
    backendUrl: result.data.BACKEND_URL.replace(/\/+$/, ""),
    internalApiKey: result.data.INTERNAL_API_KEY,
    trustProxyHeaders: result.data.TRUST_PROXY_HEADERS,
  };
}

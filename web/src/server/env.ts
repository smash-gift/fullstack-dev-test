import "server-only";
import { z } from "zod";

const ServerEnvSchema = z.object({
  // Read at runtime on the server only; never exposed with NEXT_PUBLIC_ (SPEC §12).
  API_BASE_URL: z.url({ protocol: /^https?$/ }).default("http://backend:4000"),
});

export type ServerEnv = z.infer<typeof ServerEnvSchema>;

/** A configuration problem, told apart from the backend being unreachable in the logs. */
export class ServerConfigError extends Error {
  override name = "ServerConfigError";
}

export function getServerEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  const result = ServerEnvSchema.safeParse({ API_BASE_URL: source.API_BASE_URL || undefined });
  if (!result.success) {
    throw new ServerConfigError(
      `Invalid web server configuration: ${result.error.issues.map((i) => i.path.join(".")).join(", ")}`,
    );
  }
  return result.data;
}

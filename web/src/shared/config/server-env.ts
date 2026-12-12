import 'server-only';
import { z } from 'zod';

// Server-only on purpose: the browser must never learn the API URL. It only calls same-origin
// BFF routes (/api/*), and the BFF (task 9.2) is the one place that reads API_URL. `server-only`
// turns an accidental import from a client component into a build error.
const schema = z.object({
  API_URL: z.url({ protocol: /^https?$/, error: 'API_URL must be an http(s) URL' }),
});

export type ServerEnv = z.infer<typeof schema>;

// Parsed on every call, not cached: the schema is tiny, and it keeps each test (and a config
// error after a restart) honest instead of frozen at the first request. Not at import either, so
// `next build` does not need runtime-only variables.
export function getServerEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  const result = schema.safeParse(source);
  if (!result.success) {
    // Names the variable, never echoes values.
    throw new Error(`Invalid server environment: ${z.prettifyError(result.error)}`);
  }
  return result.data;
}

// How many reverse proxies stand between the browser and Next.js and are trusted to append to
// X-Forwarded-For / X-Forwarded-Proto. 0 (default): the browser talks to Next.js directly, so
// those headers are client-controlled and ignored. Kept apart from API_URL so code that only
// needs this (the origin check) does not also require the API to be configured.
const hopsSchema = z.coerce
  .number({ error: 'TRUSTED_PROXY_HOPS must be an integer between 0 and 10' })
  .int()
  .min(0)
  .max(10);

export function getTrustedProxyHops(
  source: Record<string, string | undefined> = process.env,
): number {
  const raw = source.TRUSTED_PROXY_HOPS;
  if (raw === undefined || raw.trim() === '') return 0;
  const result = hopsSchema.safeParse(raw);
  if (!result.success) {
    throw new Error('Invalid server environment: TRUSTED_PROXY_HOPS must be an integer 0-10');
  }
  return result.data;
}

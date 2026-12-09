import 'server-only';
import { z } from 'zod';

const schema = z.object({ SUGGESTIONS_API_URL: z.url() });

// Read on use, not on import: `next build` loads route modules with no env.
export function readServerEnv() {
  return schema.parse({ SUGGESTIONS_API_URL: process.env.SUGGESTIONS_API_URL });
}

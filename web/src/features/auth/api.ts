import { z } from 'zod';
import { createApiClient } from '../../shared/lib/api-client';

const client = createApiClient();
const okSchema = z.object({ ok: z.literal(true) });

/** Trades a fresh Firebase ID token for the httpOnly session cookie (set by the BFF response). */
export async function createSession(idToken: string): Promise<void> {
  await client.request('/api/auth/session', {
    method: 'POST',
    body: { idToken },
    parse: (data) => okSchema.parse(data),
  });
}

/** The BFF clears the cookie and always answers 200, even without a session. */
export async function endSession(): Promise<void> {
  await client.request('/api/auth/logout', {
    method: 'POST',
    parse: (data) => okSchema.parse(data),
  });
}

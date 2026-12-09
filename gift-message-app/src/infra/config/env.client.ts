import { z } from 'zod';

const schema = z.object({
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: z.string().min(1),
  NEXT_PUBLIC_FIREBASE_API_KEY: z.string().min(1),
  NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL: z.url().optional(),
});

// Next inlines a NEXT_PUBLIC_ variable only where it is read by its full name.
export function readClientEnv() {
  return schema.parse({
    NEXT_PUBLIC_FIREBASE_PROJECT_ID:
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    NEXT_PUBLIC_FIREBASE_API_KEY: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL:
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL || undefined,
  });
}

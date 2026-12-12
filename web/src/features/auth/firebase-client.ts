import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, inMemoryPersistence, initializeAuth, type Auth } from 'firebase/auth';

// Emulator-friendly defaults: the Auth emulator accepts any key and the demo- project prefix makes
// the Firebase tooling refuse to touch real resources. They are only usable together with
// NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL (see the checks below); a real deployment sets the key
// and project id itself.
const DEFAULT_API_KEY = 'fake-api-key-for-emulator';
const DEFAULT_PROJECT_ID = 'demo-smash';

let cached: Auth | undefined;

const nonEmpty = (value: string | undefined): string | undefined =>
  value === undefined || value === '' ? undefined : value;

/**
 * Lazy singleton so importing the feature costs nothing on pages that never sign in.
 *
 * Why `initializeAuth` with `inMemoryPersistence` instead of `getAuth`: the only session of this
 * app is the httpOnly cookie issued by the BFF. `getAuth` would persist the Firebase user (and its
 * refresh token) in IndexedDB, readable by any script that ever runs on the origin, which would
 * undo the point of the cookie. Memory persistence dies with the tab.
 *
 * NEXT_PUBLIC_* values must be read as literal `process.env.NAME` so Next can inline them into the
 * browser bundle at build time; an empty string counts as unset (a blank `.env` line).
 */
export function getFirebaseAuth(): Auth {
  if (cached !== undefined) return cached;

  const apiKey = nonEmpty(process.env.NEXT_PUBLIC_FIREBASE_API_KEY) ?? DEFAULT_API_KEY;
  const projectId = nonEmpty(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID) ?? DEFAULT_PROJECT_ID;
  const emulatorUrl = nonEmpty(process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL);

  // Fail loudly instead of defaulting the emulator URL: a silent http://127.0.0.1:9099 would also
  // need a matching CSP entry and would hide a missing variable behind a "could not reach the
  // server" login error. With no emulator the SDK would call googleapis with a fake key.
  if (emulatorUrl === undefined && projectId.startsWith('demo-')) {
    throw new Error(
      `Firebase project "${projectId}" is an emulator project: set NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL ` +
        '(e.g. http://127.0.0.1:9099) or configure a real NEXT_PUBLIC_FIREBASE_PROJECT_ID and API key.',
    );
  }
  // The CSP ignores the emulator in production too, so such a build could never sign in anyway.
  // Exception: NEXT_PUBLIC_ALLOW_AUTH_EMULATOR=true, the explicit opt-in of the local Docker demo
  // (a production build against emulators). Off by default; the CSP honours the same flag.
  const allowEmulator = process.env.NEXT_PUBLIC_ALLOW_AUTH_EMULATOR === 'true';
  if (emulatorUrl !== undefined && process.env.NODE_ENV === 'production' && !allowEmulator) {
    throw new Error(
      'NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL must not be set in a production build.',
    );
  }

  const auth = initializeAuth(initializeApp({ apiKey, projectId }), {
    persistence: inMemoryPersistence,
  });
  if (emulatorUrl !== undefined) {
    // The warning banner it injects is inline-styled DOM, noise (and CSP-hostile) for a dev setup.
    connectAuthEmulator(auth, emulatorUrl, { disableWarnings: true });
  }
  cached = auth;
  return auth;
}

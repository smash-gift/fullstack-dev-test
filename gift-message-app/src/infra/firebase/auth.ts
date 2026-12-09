import { getApps, initializeApp } from 'firebase/app';
import {
  type Auth,
  connectAuthEmulator,
  getAuth,
  signInAnonymously,
  type User,
} from 'firebase/auth';
import { readClientEnv } from '@/infra/config/env.client';

let auth: Auth | undefined;
let pendingSignIn: Promise<User> | undefined;

function firebaseAuth(): Auth {
  if (auth) return auth;
  const env = readClientEnv();
  const app =
    getApps()[0] ??
    initializeApp({
      projectId: env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      apiKey: env.NEXT_PUBLIC_FIREBASE_API_KEY,
    });
  auth = getAuth(app);
  if (env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL) {
    connectAuthEmulator(auth, env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL, {
      disableWarnings: true,
    });
  }
  return auth;
}

export async function signIn(): Promise<User> {
  const auth = firebaseAuth();
  // The user restored from the browser is reused, not replaced on every load.
  await auth.authStateReady();
  if (auth.currentUser) return auth.currentUser;
  // Shared so concurrent callers (StrictMode runs effects twice) make one user.
  pendingSignIn ??= signInAnonymously(auth)
    .then((credential) => credential.user)
    .finally(() => {
      pendingSignIn = undefined;
    });
  return pendingSignIn;
}

export async function getIdToken(forceRefresh = false): Promise<string> {
  const user = await signIn();
  return user.getIdToken(forceRefresh);
}

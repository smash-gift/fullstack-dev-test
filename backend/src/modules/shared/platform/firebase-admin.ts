import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import type { App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { Auth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import type { AppConfig } from './config.js';

// Reaching the emulators needs no code: firebase-admin reads FIRESTORE_EMULATOR_HOST and
// FIREBASE_AUTH_EMULATOR_HOST itself and then skips credentials (config.ts validates them).
const APP_NAME = 'smash-backend';

type FirebaseConfig = Pick<AppConfig, 'FIREBASE_PROJECT_ID'>;

function resolveApp(config: FirebaseConfig): App {
  // One app per process: initializeApp throws on a duplicate name, and a second app would open a
  // second gRPC channel pool for no benefit.
  const existing = getApps().find((app) => app.name === APP_NAME);
  if (existing) {
    // Silently reusing an app bound to another project would send data to the wrong project.
    if (existing.options.projectId !== config.FIREBASE_PROJECT_ID) {
      throw new Error('Firebase app is already initialised for a different project');
    }
    return existing;
  }
  // No explicit credential: the SDK resolves Application Default Credentials lazily, so nothing
  // is read (or required) at construction time.
  return initializeApp({ projectId: config.FIREBASE_PROJECT_ID }, APP_NAME);
}

// Lazy on purpose: importing this module (or building the app in tests) must not initialise the
// SDK or touch the network. The clients are created on first use.
export function getFirestoreClient(config: FirebaseConfig): Firestore {
  return getFirestore(resolveApp(config));
}

export function getAuthClient(config: FirebaseConfig): Auth {
  return getAuth(resolveApp(config));
}

// For one-shot scripts (the seed): terminate Firestore and delete the app so open channels do not
// keep the process alive. A no-op when no client was ever created.
export async function closeFirebaseClients(): Promise<void> {
  const app = getApps().find((candidate) => candidate.name === APP_NAME);
  if (!app) return;
  await getFirestore(app).terminate();
  await deleteApp(app);
}

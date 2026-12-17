import { type FirebaseApp, getApp, getApps, initializeApp } from "firebase/app";
import { type Auth, connectAuthEmulator, getAuth } from "firebase/auth";
import { type Firestore, connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { type Functions, connectFunctionsEmulator, getFunctions } from "firebase/functions";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "demo-api-key",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "demo-smash-messages.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "demo-smash-messages",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "1:0:web:demo",
};

const useEmulators = process.env.NEXT_PUBLIC_USE_EMULATORS !== "false";

function firebaseApp(): FirebaseApp {
  return getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
}

let auth: Auth | undefined;
let db: Firestore | undefined;
let functions: Functions | undefined;

export function clientAuth(): Auth {
  if (!auth) {
    auth = getAuth(firebaseApp());
    if (useEmulators) {
      connectAuthEmulator(auth, envHost("NEXT_PUBLIC_AUTH_EMULATOR_URL", "http://127.0.0.1:9099"), {
        disableWarnings: true,
      });
    }
  }
  return auth;
}

export function clientDb(): Firestore {
  if (!db) {
    db = getFirestore(firebaseApp());
    if (useEmulators) {
      const url = new URL(envHost("NEXT_PUBLIC_FIRESTORE_EMULATOR_URL", "http://127.0.0.1:8080"));
      connectFirestoreEmulator(db, url.hostname, Number(url.port));
    }
  }
  return db;
}

export function clientFunctions(): Functions {
  if (!functions) {
    functions = getFunctions(firebaseApp(), "us-central1");
    if (useEmulators) {
      const url = new URL(envHost("NEXT_PUBLIC_FUNCTIONS_EMULATOR_URL", "http://127.0.0.1:5001"));
      connectFunctionsEmulator(functions, url.hostname, Number(url.port));
    }
  }
  return functions;
}

function envHost(name: string, fallback: string): string {
  const value = process.env[name];
  return value && value.length > 0 ? value : fallback;
}

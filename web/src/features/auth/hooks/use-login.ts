'use client';

import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { useRef, useState } from 'react';
import { createSession } from '../api';
import { authErrorMessage, isCredentialError } from '../error-copy';
import { getFirebaseAuth } from '../firebase-client';

export interface Credentials {
  email: string;
  password: string;
}

export interface UseLoginOptions {
  /** Runs after the BFF set the cookie, e.g. refresh the router so the server renders the signed-in view. */
  onSuccess: () => void;
}

/** Container hook: Firebase sign-in, hand the ID token to the BFF, then forget the Firebase user. */
export function useLogin({ onSuccess }: UseLoginOptions) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; credentials: boolean } | null>(null);
  // A ref, not `pending`: two submits in the same tick would both see the stale `false` state.
  const inFlight = useRef(false);

  // Not memoised: the consumers are plain DOM handlers, so a stable identity buys nothing.
  async function login({ email, password }: Credentials): Promise<void> {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    const auth = getFirebaseAuth();
    let succeeded = false;
    try {
      const credential = await signInWithEmailAndPassword(auth, email, password);
      const idToken = await credential.user.getIdToken();
      // The BFF rejects tokens older than 5 min (RECENT_SIGN_IN_REQUIRED), hence a fresh one.
      await createSession(idToken);
      succeeded = true;
    } catch (caught) {
      setError({ message: authErrorMessage(caught), credentials: isCredentialError(caught) });
    } finally {
      // The session now lives in the httpOnly cookie; keeping a signed-in Firebase user in the
      // page would be a second, script-reachable credential. A failure here is harmless
      // (memory-only state), so it must not turn a successful login into an error.
      await signOut(auth).catch(() => undefined);
    }
    if (succeeded) {
      // `pending` and `inFlight` deliberately stay set: the form must not come back to life
      // before the refreshed server view replaces it (that gap invites a second submit).
      onSuccess();
      return;
    }
    inFlight.current = false;
    setPending(false);
  }

  return {
    login,
    pending,
    errorMessage: error?.message ?? null,
    invalidCredentials: error?.credentials ?? false,
  };
}

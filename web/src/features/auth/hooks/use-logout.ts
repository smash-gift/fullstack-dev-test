'use client';

import { useRef, useState } from 'react';
import { endSession } from '../api';
import { logoutErrorMessage } from '../error-copy';

export interface UseLogoutOptions {
  /** Runs after the cookie was cleared, e.g. refresh the router so the server renders the login view. */
  onSuccess: () => void;
}

export function useLogout({ onSuccess }: UseLogoutOptions) {
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const inFlight = useRef(false);

  async function logout(): Promise<void> {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setErrorMessage(null);
    try {
      await endSession();
    } catch (caught) {
      setErrorMessage(logoutErrorMessage(caught));
      inFlight.current = false;
      setPending(false);
      return;
    }
    // Stays pending until the refreshed server view replaces this button (see useLogin).
    onSuccess();
  }

  return { logout, pending, errorMessage };
}

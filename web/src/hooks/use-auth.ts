"use client";

import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { useEffect, useState } from "react";
import { clientAuth } from "@/lib/firebase";

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    return onAuthStateChanged(clientAuth(), (next) => {
      setUser(next);
      setReady(true);
    });
  }, []);

  async function signIn(): Promise<void> {
    setError(false);
    try {
      await signInWithPopup(clientAuth(), new GoogleAuthProvider());
    } catch (caught) {
      if (!isQuietAuthError(caught)) setError(true);
    }
  }

  async function signOutUser(): Promise<void> {
    setError(false);
    await signOut(clientAuth());
  }

  return { user, ready, error, signIn, signOut: signOutUser };
}

function isQuietAuthError(error: unknown): boolean {
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
  return code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request";
}

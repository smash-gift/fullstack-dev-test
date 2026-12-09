'use client';

import { type ReactNode, useEffect } from 'react';
import { signIn } from '@/infra/firebase/auth';

export function AuthProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    // A failed sign-in is tried again when a request asks for a token.
    signIn().catch(() => undefined);
  }, []);
  return children;
}

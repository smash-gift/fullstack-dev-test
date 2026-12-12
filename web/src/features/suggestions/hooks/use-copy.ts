'use client';

import { useEffect, useRef, useState } from 'react';
import type { CopyStatus } from '../types';

const RESET_MS = 2500;

/** Clipboard copy with a short-lived status. Failure (no API, insecure context, denied) is reported, never thrown. */
export function useCopy() {
  const [status, setStatus] = useState<CopyStatus>({ state: 'idle' });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );

  async function copy(id: string, text: string): Promise<void> {
    clearTimeout(timer.current);
    let next: CopyStatus;
    try {
      await navigator.clipboard.writeText(text);
      next = { state: 'copied', id };
    } catch {
      next = { state: 'failed', id };
    }
    setStatus(next);
    timer.current = setTimeout(() => {
      setStatus({ state: 'idle' });
    }, RESET_MS);
  }

  return { status, copy };
}

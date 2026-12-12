'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { consumeAuthTransition } from '../auth-transition';

/**
 * The page's one `<h1>`. When login or logout swaps the whole view, the element that had focus
 * (the submit or sign-out button) is removed and focus would fall back to <body>, leaving
 * keyboard and screen-reader users at the top of nothing. So after such a transition the new
 * heading takes focus (`tabIndex={-1}`: focusable by script, not a tab stop) and its text is read.
 * On a normal page load nothing is focused. The page gives each view its own `key` so the heading
 * remounts, which is what runs this effect.
 */
export function AuthHeading({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (consumeAuthTransition()) ref.current?.focus();
  }, []);
  return (
    <h1 ref={ref} tabIndex={-1}>
      {children}
    </h1>
  );
}

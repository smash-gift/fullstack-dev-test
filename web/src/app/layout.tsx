import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Gift message suggestions',
  description: 'AI-assisted gift message suggestions.',
};

// Explicit so the page is usable at 375 px without browser zoom heuristics.
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // The CSP nonce is minted per request in proxy.ts, so every page must render per request
  // (a statically prerendered page would carry no valid nonce and its scripts would be blocked).
  await connection();
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

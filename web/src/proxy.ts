import { NextResponse, type NextRequest } from 'next/server';
import { buildCsp, generateNonce } from './shared/security/csp';

// Next 16 name of middleware.ts. Runs per request to mint the CSP nonce: Next.js reads the nonce
// from the CSP *request* header and stamps it on its own scripts, so the header goes on both.
export function proxy(request: NextRequest): NextResponse {
  const nonce = generateNonce();
  const csp = buildCsp({
    nonce,
    isDev: process.env.NODE_ENV === 'development',
    isProduction: process.env.NODE_ENV === 'production',
    authEmulatorUrl: process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL,
    allowEmulatorInProduction: process.env.NEXT_PUBLIC_ALLOW_AUTH_EMULATOR === 'true',
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  // Skip static assets and prefetches: they carry no HTML to protect and must stay cacheable.
  matcher: [
    {
      source: '/((?!_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};

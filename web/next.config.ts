import path from 'node:path';
import type { NextConfig } from 'next';

// Static security headers. The Content-Security-Policy is NOT here: it needs a per-request nonce,
// so it is set by src/proxy.ts (see shared/security/csp.ts for the policy and the reasoning).
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Legacy twin of CSP frame-ancestors for browsers that ignore it.
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  // Ignored by browsers on plain http (local dev), enforced behind TLS.
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Self-contained server bundle for the Docker image (task 7.3). In an npm workspace the
  // tracing root must be the repo root, or hoisted node_modules are left out of the bundle.
  output: 'standalone',
  outputFileTracingRoot: path.resolve(import.meta.dirname, '..'),
  headers: () => Promise.resolve([{ source: '/:path*', headers: securityHeaders }]),
};

export default nextConfig;

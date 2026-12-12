export interface CspOptions {
  /** Fresh, unguessable value per request; allows only the scripts/styles Next.js itself emits. */
  nonce: string;
  /** Next dev needs eval (React stack reconstruction) and inline styles (HMR); production does not. */
  isDev: boolean;
  /**
   * Firebase Auth emulator URL (the browser SDK talks to it in dev). Only the origin is used.
   * Unset or empty means real Firebase: the two Auth hosts are allowed instead. A set but
   * malformed value opens nothing (fail closed).
   */
  authEmulatorUrl?: string | undefined;
  /** NODE_ENV=production: an emulator URL is then ignored (a leftover dev variable must not widen the policy). */
  isProduction?: boolean | undefined;
  /**
   * Explicit opt-in (NEXT_PUBLIC_ALLOW_AUTH_EMULATOR=true) that lets the emulator URL count even
   * when isProduction is true. Only for the local Docker demo, which runs a production build
   * against emulators. Defaults to off, so a stray dev variable still cannot widen a real policy.
   */
  allowEmulatorInProduction?: boolean | undefined;
}

// The only hosts the Firebase Auth web SDK needs for email/password sign-in (sign-in and the ID
// token exchange). Nothing else from googleapis is allowed.
const FIREBASE_AUTH_HOSTS = [
  'https://identitytoolkit.googleapis.com',
  'https://securetoken.googleapis.com',
];

/** Origin of a configured URL, or undefined when unset or malformed (fail closed: nothing extra is allowed). */
function originOf(url: string | undefined): string | undefined {
  if (url === undefined || url === '') return undefined;
  try {
    const { origin } = new URL(url);
    return origin === 'null' ? undefined : origin;
  } catch {
    return undefined;
  }
}

/**
 * Strict, nonce-based CSP for the App Router. Why nonce and not a static policy: Next.js emits
 * inline bootstrap scripts, so a static `script-src 'self'` would break hydration, while
 * `'unsafe-inline'` would defeat the policy. `'strict-dynamic'` lets the nonced bootstrap load the
 * route chunks without listing hosts. Nonces force dynamic rendering, which this app needs anyway
 * (tenant comes from the Host header).
 *
 * `connect-src 'self'` is the point of the BFF: the browser only ever calls its own origin.
 */
export function buildCsp({
  nonce,
  isDev,
  authEmulatorUrl,
  isProduction,
  allowEmulatorInProduction,
}: CspOptions): string {
  const emulatorConfigured =
    (isProduction !== true || allowEmulatorInProduction === true) &&
    authEmulatorUrl !== undefined &&
    authEmulatorUrl !== '';
  const extraConnect = emulatorConfigured
    ? [originOf(authEmulatorUrl)].filter((origin) => origin !== undefined)
    : FIREBASE_AUTH_HOSTS;
  const directives: [string, string[]][] = [
    ['default-src', ["'self'"]],
    [
      'script-src',
      ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(isDev ? ["'unsafe-eval'"] : [])],
    ],
    ['style-src', ["'self'", ...(isDev ? ["'unsafe-inline'"] : [`'nonce-${nonce}'`])]],
    ['img-src', ["'self'", 'blob:', 'data:']],
    ['font-src', ["'self'"]],
    ['connect-src', ["'self'", ...extraConnect]],
    ['object-src', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'"]],
    ['frame-ancestors', ["'none'"]],
  ];
  return directives.map(([name, values]) => `${name} ${values.join(' ')}`).join('; ');
}

/** 128 random bits, base64: the nonce format CSP expects. Uses Web Crypto (available in the proxy runtime). */
export function generateNonce(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}

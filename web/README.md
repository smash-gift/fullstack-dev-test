# @smash/web

Next.js (App Router) front end and BFF. Structure:

- `src/app/` thin routes + BFF Route Handlers (`app/api`, task 9.2). Imports a feature only through its `index.ts`.
- `src/features/<name>/` `hooks/` (container) + `components/` (presentation) + `api.ts`. Components never import `hooks/` or `api.ts`
  (dependency-cruiser rule `feature-components-presentational`); a feature is reached only via its `index.ts`.
- `src/shared/` `lib/api-client` (browser, same-origin `/api/*` only), `config/server-env.ts` (server-only, `API_URL`), `security/csp.ts`.
- `src/proxy.ts` sets the per-request nonce CSP (Next 16 name of `middleware.ts`); static headers live in `next.config.ts`.

Configuration (see `.env.example`):

- `API_URL` (server only, required): where the BFF reaches the API. The browser never learns it.
- `COOKIE_SECURE` (optional): the session cookie is `__Host-session` + `Secure` in production and plain `session` otherwise.
  `true` forces Secure; `false` (local HTTP only) is refused when `NODE_ENV=production`.
- `TRUSTED_PROXY_HOPS` (optional, default `0`): number of trusted reverse proxies in front of Next.js. With `0`, the incoming
  `X-Forwarded-For`/`-Proto` are ignored (a browser could forge them) and the API receives no client IP, so its per-IP limits
  see the whole web tier as one client. With `N > 0` the Nth `X-Forwarded-For` entry from the right is forwarded; only valid
  when the web port is reachable solely through those proxies.
- `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL` (optional, dev only; adds its origin to the CSP `connect-src`).
- `NEXT_PUBLIC_FIREBASE_API_KEY` / `NEXT_PUBLIC_FIREBASE_PROJECT_ID` / `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL`: Firebase client config used by
  `features/auth`.
  - Where they live: Next.js loads env files from the `web/` directory (`web/.env.local`, `web/.env`), not from the repo-root `.env`.
    The `NEXT_PUBLIC_*` values are inlined at build time (restart `next dev` after editing; set them as build args for the image).
  - Emulator (dev): project `demo-smash` + fake key + `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099`. A `demo-` project without
    the emulator URL throws a configuration error on purpose (it would call real Firebase with a fake key and be blocked by the CSP).
    The URL is not defaulted so a missing variable is loud instead of a vague "could not reach the server".
  - Real Firebase: set a real key and project id and leave the emulator URL unset. The CSP then allows exactly
    `https://identitytoolkit.googleapis.com` and `https://securetoken.googleapis.com` in `connect-src`. With `NODE_ENV=production` the emulator URL
    is ignored by the CSP and refused by the client.
  - The client SDK keeps no persistence (`inMemoryPersistence`) and signs out right after the BFF issued the httpOnly cookie.

Docker (task 7.3): `web/Dockerfile` is a multi-stage build (Next `output: 'standalone'`, non-root `node` user, `NODE_ENV=production`).
Build from the repo root; `docker compose up -d --build --wait` serves `http://acme.localhost:3000` and `http://globex.localhost:3000`.

- The `NEXT_PUBLIC_*` values are build args (see the `web` service in `docker-compose.yml`).
- `NEXT_PUBLIC_ALLOW_AUTH_EMULATOR=true` (build arg) is the explicit, off-by-default opt-in that lets the production build
  use `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL` (client and CSP both honour it). Only the local compose demo sets it.
- The Auth emulator is published on `127.0.0.1:9099` only because the browser signs in against it directly.
- `node scripts/smoke-web.mjs` (repo root, stack up) is the host-side end-to-end check: login page + CSP, session cookie flags
  (`__Host-session`, Secure, HttpOnly, no Domain), authorized suggestions call, and the tenant boundary (globex cookie on acme -> 403).
  The password is read from `SEED_DEMO_PASSWORD` (env or root `.env`) and never printed.

Deployment checklist for real Firebase (not needed for the emulator):

- Keep Email Enumeration Protection enabled on the Firebase project, so sign-in errors cannot reveal which emails exist.
- Restrict the Web API key (HTTP referrers for the tenant domains, and only the Identity Toolkit and Secure Token APIs). The key is public by
  design; restrictions are what limit its abuse.

Auth UI: `app/page.tsx` shows the login (`features/auth`) or the signed-in shell depending on the mere presence of the session cookie
(`shared/session/has-session-hint.ts`, which checks only the cookie name the BFF would read, shared via `shared/session/session-cookie-name.ts`). That is a UI hint only; the API validates every session. The tenant in the heading comes from
the Host and is display-only.

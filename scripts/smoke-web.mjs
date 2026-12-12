// Host-side smoke test of the published web app (task 7.3). Run after `docker compose up -d --build --wait`:
//   node scripts/smoke-web.mjs
// Needs SEED_DEMO_PASSWORD in the environment or in the repo-root .env (read here, never printed).
// Optional: WEB_PORT (3000), AUTH_EMULATOR (127.0.0.1:9099), WEB_BASE_DOMAIN (localhost).
//
// Plays a browser: signs in against the published Auth emulator, exchanges the ID token for the
// BFF session cookie, calls the suggestions route, and checks the tenant boundary and the CSP.
// acme.localhost resolves to loopback in browsers and in modern resolvers; to stay independent of
// the host resolver the requests connect to 127.0.0.1 and only set the Host header.
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webPort = Number(process.env.WEB_PORT ?? 3000);
const authEmulator = process.env.AUTH_EMULATOR ?? '127.0.0.1:9099';
const domain = process.env.WEB_BASE_DOMAIN ?? 'localhost';

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

function readPassword() {
  if (process.env.SEED_DEMO_PASSWORD) return process.env.SEED_DEMO_PASSWORD;
  try {
    const line = readFileSync(path.join(root, '.env'), 'utf8')
      .split(/\r?\n/)
      .find((l) => l.startsWith('SEED_DEMO_PASSWORD='));
    return line
      ?.slice('SEED_DEMO_PASSWORD='.length)
      .trim()
      .replace(/^["']|["']$/g, '');
  } catch {
    return undefined;
  }
}
const password = readPassword();
if (!password) {
  console.error('SMOKE FAIL: SEED_DEMO_PASSWORD is not set (env or .env)');
  process.exit(1);
}

// node:http instead of fetch: fetch forbids overriding Host/Origin-style headers in some runtimes.
const request = (method, tenant, urlPath, { headers = {}, body } = {}) =>
  new Promise((resolve, reject) => {
    const host = `${tenant}.${domain}:${webPort}`;
    const req = http.request(
      { host: '127.0.0.1', port: webPort, method, path: urlPath, headers: { host, ...headers } },
      (res) => {
        let text = '';
        res.on('data', (c) => (text += c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text, host }));
      },
    );
    req.on('error', reject);
    req.setTimeout(20000, () => req.destroy(new Error('timeout')));
    if (body !== undefined) req.write(body);
    req.end();
  });

async function idTokenFor(email) {
  const res = await fetch(
    `http://${authEmulator}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  if (!res.ok) throw new Error(`Auth emulator sign-in for ${email} returned ${res.status}`);
  return (await res.json()).idToken;
}

const login = async (tenant, email) => {
  const idToken = await idTokenFor(email);
  const origin = `http://${tenant}.${domain}:${webPort}`;
  const res = await request('POST', tenant, '/api/auth/session', {
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ idToken }),
  });
  const setCookie = [res.headers['set-cookie'] ?? []].flat().join('\n');
  return { res, setCookie, cookie: setCookie.split(';')[0] };
};

const suggest = (tenant, cookie, origin) =>
  request('POST', tenant, '/api/suggestions', {
    headers: { 'content-type': 'application/json', cookie, origin },
    body: JSON.stringify({
      occasion: { kind: 'birthday' },
      relationship: { kind: 'friend' },
      locale: 'en',
      // false: served from cache after the first call, so reruns do not burn the monthly quota.
      regenerate: false,
    }),
  });

// 1. The login page and its CSP (must allow exactly the emulator origin the browser SDK calls).
const page = await request('GET', 'acme', '/');
const csp = String(page.headers['content-security-policy'] ?? '');
check(page.status === 200, `GET acme / -> 200 (got ${page.status})`);
check(/<form|type="password"/i.test(page.text), 'login page HTML contains the form');
check(
  /connect-src[^;]*http:\/\/127\.0\.0\.1:9099(\s|;|$)/.test(csp),
  `CSP connect-src contains the emulator origin (${csp.match(/connect-src[^;]*/)?.[0]})`,
);

// 2. Session cookie issued by the BFF.
const acme = await login('acme', 'demo@acme.test');
check(acme.res.status === 200, `POST acme /api/auth/session -> 200 (got ${acme.res.status})`);
check(acme.setCookie.startsWith('__Host-session='), 'cookie is __Host-session');
check(/;\s*Secure/i.test(acme.setCookie), 'cookie is Secure');
check(/;\s*HttpOnly/i.test(acme.setCookie), 'cookie is HttpOnly');
check(!/;\s*Domain=/i.test(acme.setCookie), 'cookie has no Domain attribute');

// 3. Authorized suggestions call.
const origin = `http://acme.${domain}:${webPort}`;
const ok = await suggest('acme', acme.cookie, origin);
let parsed;
try {
  parsed = JSON.parse(ok.text);
} catch {
  parsed = undefined;
}
check(ok.status === 200, `POST acme /api/suggestions -> 200 (got ${ok.status})`);
check(
  Array.isArray(parsed?.suggestions) && parsed.suggestions.length > 0,
  `response has suggestions (source: ${parsed?.source ?? 'n/a'})`,
);

// 4. Tenant boundary: a globex user's cookie on the acme host is rejected.
const globex = await login('globex', 'demo@globex.test');
check(globex.res.status === 200, `POST globex /api/auth/session -> 200 (got ${globex.res.status})`);
const cross = await suggest('acme', globex.cookie, origin);
check(cross.status === 403, `globex cookie on acme host -> 403 (got ${cross.status})`);
const own = await suggest('globex', globex.cookie, `http://globex.${domain}:${webPort}`);
check(own.status === 200, `globex cookie on globex host -> 200 (got ${own.status})`);

if (failures.length > 0) {
  console.error(`\nSMOKE FAIL: ${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nweb smoke passed');

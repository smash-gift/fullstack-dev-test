// Plays the BFF against Traefik from INSIDE the compose network (see smoke-compose.sh).
// Phases: "balance" (alternation + authenticated call + tenant header survival) and
// "failover" (keeps hammering the gateway while the script stops one replica).
const gateway = process.env.GATEWAY_URL ?? 'http://traefik:80';
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const password = process.env.SEED_DEMO_PASSWORD;
const forwardedHost = 'acme.localhost';

const fail = (message) => {
  process.stderr.write(`SMOKE FAIL: ${message}\n`);
  process.exit(1);
};
if (!password) fail('SEED_DEMO_PASSWORD is empty');

async function sessionCookie() {
  // The Auth emulator accepts any API key. Same password the seed used.
  const signIn = await fetch(
    `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'demo@acme.test', password, returnSecureToken: true }),
    },
  );
  if (!signIn.ok) fail(`Auth emulator sign-in returned ${signIn.status}`);
  const { idToken } = await signIn.json();
  const session = await fetch(`${gateway}/v1/auth/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-host': forwardedHost },
    body: JSON.stringify({ idToken }),
  });
  if (session.status !== 200) fail(`POST /v1/auth/session returned ${session.status}`);
  return (await session.json()).sessionCookie;
}

const suggest = (cookie, host = forwardedHost) =>
  fetch(`${gateway}/v1/suggestions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${cookie}`,
      'x-forwarded-host': host,
    },
    body: JSON.stringify({
      occasion: { kind: 'birthday' },
      relationship: { kind: 'friend' },
      locale: 'en',
      // false: cached after the first call and never burns the demo tenant's monthly quota.
      regenerate: false,
    }),
  });

const live = async () => {
  const res = await fetch(`${gateway}/health/live`);
  return { status: res.status, replicaId: res.ok ? (await res.json()).replicaId : undefined };
};

const phase = process.argv[2];

if (phase === 'balance') {
  const seen = [];
  for (let i = 0; i < 12; i += 1) {
    const r = await live();
    if (r.status !== 200) fail(`/health/live returned ${r.status}`);
    seen.push(r.replicaId);
  }
  const distinct = new Set(seen);
  console.log(`replicaIds in order: ${seen.join(' ')}`);
  if (distinct.size !== 2) fail(`expected 2 distinct replicaIds, saw ${distinct.size}`);

  const cookie = await sessionCookie();
  const ok = await suggest(cookie);
  console.log(`POST /v1/suggestions (acme) -> ${ok.status}`);
  if (ok.status !== 200) fail('authenticated suggestion did not return 200');
  const body = await ok.json();
  console.log(`  source=${body.source}`);
  // If Traefik had overwritten X-Forwarded-Host, the acme request above would already be a 403;
  // this proves the header is what the tenant check reads (a different host must be refused).
  const wrongTenant = await suggest(cookie, 'globex.localhost');
  console.log(`POST /v1/suggestions (acme cookie, globex host) -> ${wrongTenant.status}`);
  if (wrongTenant.status !== 403) fail('cross-tenant host was not refused with 403');
  // The per-user rate limit is 10/min (shared across replicas through Redis), so the sample stays
  // well below it. Same session cookie served by whichever replica: stateless proof across the sample.
  for (let i = 0; i < 3; i += 1) {
    const r = await suggest(cookie);
    if (r.status !== 200) fail(`suggestion #${i} returned ${r.status}`);
  }
  console.log('3 more authenticated suggestions -> all 200 (cookie valid on every replica)');
} else if (phase === 'failover') {
  const cookie = await sessionCookie();
  const counts = {};
  const replicas = new Set();
  const end = Date.now() + Number(process.argv[3] ?? 14) * 1000;
  let n = 0;
  while (Date.now() < end) {
    const r = await live();
    counts[r.status] = (counts[r.status] ?? 0) + 1;
    if (r.replicaId) replicas.add(r.replicaId);
    if (n % 30 === 0) {
      const s = await suggest(cookie);
      counts[`suggest-${s.status}`] = (counts[`suggest-${s.status}`] ?? 0) + 1;
    }
    n += 1;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  console.log(`status counts during failover: ${JSON.stringify(counts)}`);
  console.log(`replicaIds answering: ${[...replicas].join(' ')}`);
  if (replicas.size !== 2)
    fail(`expected traffic on 2 replicas before the stop, saw ${replicas.size}`);
  const bad = Object.keys(counts).filter((k) => k !== '200' && k !== 'suggest-200');
  if (bad.length > 0) fail(`non-200 responses during failover: ${bad.join(', ')}`);
} else {
  fail('usage: smoke-client.mjs balance | failover [seconds]');
}

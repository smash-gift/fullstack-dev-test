// Production-mode CSP smoke test: builds, starts `next start` on a free port and checks the real
// HTML against the real header. Unit tests cannot catch what dev mode hides (dev allows inline
// styles and eval; production blocks them), so this is the only place that proves the markup
// fits the strict policy. Run: npm run smoke:csp -w web
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nextBin = createRequire(import.meta.url).resolve('next/dist/bin/next');
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

const build = spawnSync(process.execPath, [nextBin, 'build'], { cwd: webDir, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);

const port = await freePort();
const server = spawn(process.execPath, [nextBin, 'start', '-p', String(port), '-H', '127.0.0.1'], {
  cwd: webDir,
  stdio: 'inherit',
});

try {
  let response;
  for (let attempt = 0; attempt < 60 && response === undefined; attempt++) {
    response = await fetch(`http://127.0.0.1:${port}/`).catch(() => undefined);
    if (response === undefined) await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (response === undefined) throw new Error('server did not start');

  const csp = response.headers.get('content-security-policy') ?? '';
  const html = await response.text();
  const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];

  check(nonce !== undefined, 'CSP header carries a nonce');
  check(!csp.includes('unsafe-'), 'CSP has no unsafe-* in production');
  const scripts = html.match(/<script\b[^>]*>/g) ?? [];
  check(scripts.length > 0, `page has script tags (${scripts.length})`);
  const bad = scripts.filter((tag) => nonce === undefined || !tag.includes(`nonce="${nonce}"`));
  check(bad.length === 0, `every <script> carries the nonce (${bad.length} without)`);
  check(!/\sstyle\s*=/.test(html), 'no inline style= attributes (blocked by style-src in prod)');
} catch (error) {
  check(false, String(error));
} finally {
  // Wait for the child to exit and set exitCode instead of calling process.exit(): exiting while
  // handles are still closing trips a libuv assertion on Windows.
  const exited = new Promise((resolve) => server.once('exit', resolve));
  server.kill();
  await exited;
}
process.exitCode = failures.length === 0 ? 0 : 1;

#!/usr/bin/env node
// Stop hook. Before Claude ends its turn, run the type check, the linter and
// the tests. If any of them fails, print its output to stderr and exit 2: the
// harness then keeps Claude working on that output instead of letting the turn
// end on a broken tree.
//
// The checks are the root npm scripts, which run in every workspace, so the
// hook follows whatever package.json says they do. They run in parallel and
// are reported in order. The repository is built in stages, so a script that
// does not exist yet is left out instead of failing. With a clean working tree
// (`git status --porcelain` empty) nothing runs.
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const CHECKS = ['typecheck', 'lint', 'test'];

// Only the tail of a failing check's output is sent back, to keep it readable.
const MAX_LINES = 120;

const ANSI = /\x1b\[[0-9;]*m/g;

function readStdin() {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) return resolve('');
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => (data += chunk));
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', () => resolve(''));
  });
}

// True only when git answers and reports nothing to commit. If git fails (not
// a repository, git missing), the tree counts as dirty and the checks run.
function isTreeClean(cwd) {
  const r = spawnSync('git', ['status', '--porcelain'], {
    cwd,
    encoding: 'utf8',
  });
  return r.status === 0 && r.stdout.trim() === '';
}

// The checks the root package.json defines. No package.json means none yet. A
// package.json that does not parse would make every check fail with no output
// under --silent, so it is reported here instead.
function availableChecks(cwd) {
  let text;
  try {
    text = readFileSync(join(cwd, 'package.json'), 'utf8');
  } catch {
    return [];
  }
  let scripts;
  try {
    scripts = JSON.parse(text)?.scripts ?? {};
  } catch (error) {
    process.stderr.write(
      `[stop-checks] package.json is not valid JSON, so no check can run. Fix it before ending the turn.\n\n${error.message}\n`,
    );
    process.exit(2);
  }
  return CHECKS.filter(
    (name) => typeof scripts[name] === 'string' && scripts[name].trim(),
  );
}

// shell: true because npm is npm.cmd on Windows, which Node will not spawn
// directly. The command is a fixed string, never user input.
function runScript(script, cwd) {
  return new Promise((resolve) => {
    const child = spawn(`npm run --silent ${script}`, {
      cwd,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, FORCE_COLOR: '0' },
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', (error) =>
      resolve({ script, code: 1, output: `${error}` }),
    );
    child.on('close', (code) => resolve({ script, code, output }));
  });
}

function tail(text) {
  const lines = text.replace(ANSI, '').trimEnd().split(/\r?\n/);
  if (lines.length <= MAX_LINES) return lines.join('\n');
  return [
    `... (${lines.length - MAX_LINES} earlier lines omitted)`,
    ...lines.slice(-MAX_LINES),
  ].join('\n');
}

const raw = await readStdin();
let payload = {};
try {
  payload = JSON.parse(raw);
} catch {
  // No payload: still run the checks from the current directory.
}

const cwd = process.env.CLAUDE_PROJECT_DIR || payload?.cwd || process.cwd();
if (isTreeClean(cwd)) process.exit(0);

const checks = availableChecks(cwd);
if (!checks.length) process.exit(0);

const results = await Promise.all(checks.map((s) => runScript(s, cwd)));
const failed = results.filter((r) => r.code !== 0);

if (failed.length) {
  const report = failed
    .map(
      (r) => `--- npm run ${r.script} (exit ${r.code}) ---\n${tail(r.output)}`,
    )
    .join('\n\n');
  process.stderr.write(
    `[stop-checks] ${failed.length} of ${checks.length} checks failed. Fix them before ending the turn.\n\n${report}\n`,
  );
  process.exit(2);
}

process.exit(0);

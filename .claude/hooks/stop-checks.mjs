#!/usr/bin/env node
// Stop hook. Before Claude ends its turn, run the type check, the linter and
// the tests of every project. If any of them fails, print its output to stderr
// and exit 2: the harness then keeps Claude working on that output instead of
// letting the turn end on a broken tree.
//
// A project is a top-level folder of the repository with a package.json
// (gift-message-api, gift-message-app). There is no root package.json: each
// project runs its own scripts from its own folder, so the hook follows
// whatever each package.json says, and a new project is picked up without
// touching the hook. The checks run in parallel and are reported in order.
// The repository is built in stages, so a script a project does not define
// yet is left out instead of failing. With a clean working tree
// (`git status --porcelain` empty) nothing runs.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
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

// Hidden folders (.claude, .git) hold tooling, never a project.
function findProjects(root) {
  let entries;
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .filter((name) => existsSync(join(root, name, 'package.json')))
    .sort();
}

// The checks a project defines. A package.json that does not parse would make
// every check fail with no output under --silent, so it is reported here
// instead. A leading BOM is dropped first: npm accepts it, PowerShell 5 writes
// it, and JSON.parse rejects it.
function checksOf(root, project) {
  const file = `${project}/package.json`;
  let scripts;
  try {
    const text = readFileSync(join(root, project, 'package.json'), 'utf8');
    const json = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    scripts = JSON.parse(json)?.scripts ?? {};
  } catch (error) {
    process.stderr.write(
      `[stop-checks] ${file} is not valid JSON, so its checks cannot run. Fix it before ending the turn.\n\n${error.message}\n`,
    );
    process.exit(2);
  }
  return CHECKS.filter(
    (name) => typeof scripts[name] === 'string' && scripts[name].trim(),
  );
}

// shell: true because npm is npm.cmd on Windows, which Node will not spawn
// directly. The command is a fixed string, never user input.
function runCheck(root, { project, script }) {
  return new Promise((resolve) => {
    const child = spawn(`npm run --silent ${script}`, {
      cwd: join(root, project),
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, FORCE_COLOR: '0' },
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', (error) =>
      resolve({ project, script, code: 1, output: `${error}` }),
    );
    child.on('close', (code) => resolve({ project, script, code, output }));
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

const root = process.env.CLAUDE_PROJECT_DIR || payload?.cwd || process.cwd();
if (isTreeClean(root)) process.exit(0);

const checks = findProjects(root).flatMap((project) =>
  checksOf(root, project).map((script) => ({ project, script })),
);
if (!checks.length) process.exit(0);

const results = await Promise.all(checks.map((c) => runCheck(root, c)));
const failed = results.filter((r) => r.code !== 0);

if (failed.length) {
  const report = failed
    .map(
      (r) =>
        `--- ${r.project}: npm run ${r.script} (exit ${r.code}) ---\n${tail(r.output)}`,
    )
    .join('\n\n');
  process.stderr.write(
    `[stop-checks] ${failed.length} of ${checks.length} checks failed. Fix them before ending the turn.\n\n${report}\n`,
  );
  process.exit(2);
}

process.exit(0);

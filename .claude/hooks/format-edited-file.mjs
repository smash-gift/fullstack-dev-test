#!/usr/bin/env node
// PostToolUse hook for Edit|Write. Runs Prettier on the one file that was just
// edited, so Claude's edits land already formatted.
//
// Contract: the harness pipes the hook payload as JSON on stdin; we read
// tool_input.file_path. Files outside the project, files ignored by
// .gitignore / .prettierignore, and file types Prettier does not know are left
// alone. If Prettier fails (usually a syntax error), its message goes to stderr
// with exit 2, which shows it to Claude; the edit itself has already happened.
//
// The repository is built in stages and Prettier arrives with the monorepo
// setup, so until it is installed the hook does nothing instead of failing.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const require = createRequire(import.meta.url);

// Prettier's package exports hide package.json, so locate the CLI from the
// package entry point, which sits at the package root. Null when Prettier is
// not installed yet.
function findPrettierCli() {
  try {
    return join(dirname(require.resolve('prettier')), 'bin', 'prettier.cjs');
  } catch {
    return null;
  }
}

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

const raw = await readStdin();
let payload;
try {
  payload = JSON.parse(raw);
} catch {
  process.exit(0);
}

const filePath = payload?.tool_input?.file_path;
if (typeof filePath !== 'string' || !filePath) process.exit(0);

const projectDir =
  process.env.CLAUDE_PROJECT_DIR || payload?.cwd || process.cwd();
const rel = relative(projectDir, resolve(projectDir, filePath));
if (!rel || isAbsolute(rel) || rel.split(sep)[0] === '..') process.exit(0);

const prettierCli = findPrettierCli();
if (!prettierCli) process.exit(0);

// cwd = project root, so Prettier picks up its .gitignore / .prettierignore.
const result = spawnSync(
  process.execPath,
  [prettierCli, '--write', '--ignore-unknown', '--log-level', 'warn', rel],
  { cwd: projectDir, encoding: 'utf8' },
);

if (result.status !== 0) {
  process.stderr.write(
    `[format] Prettier could not format ${rel}:\n${result.stderr || result.stdout || result.error}`,
  );
  process.exit(2);
}

process.exit(0);

#!/usr/bin/env node
// PostToolUse hook for Edit|Write. Runs Prettier on the one file that was just
// edited, so Claude's edits land already formatted.
//
// Contract: the harness pipes the hook payload as JSON on stdin; we read
// tool_input.file_path. If Prettier fails (usually a syntax error), its
// message goes to stderr with exit 2, which shows it to Claude; the edit
// itself has already happened.
//
// Each project (gift-message-api, gift-message-app) installs its own Prettier
// and there is none at the root. So the hook looks for Prettier from the
// edited file's folder up to the repository root and runs it from the folder
// where it found it: that project's config, .prettierignore and .gitignore
// then apply. A file with no Prettier above it (specs, root docs, .claude),
// a file outside the repository, and a file type Prettier does not know are
// left alone.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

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

// relative() rather than string equality: on Windows the drive letter's case
// can differ between the payload and CLAUDE_PROJECT_DIR.
function isInside(root, path) {
  const rel = relative(root, path);
  return rel === '' || (!isAbsolute(rel) && rel.split(sep)[0] !== '..');
}

// The nearest folder, from `start` up to `root`, with Prettier installed in
// its node_modules. The search stops at `root`, so a Prettier above the
// repository is never used.
function findPrettierProject(root, start) {
  for (let dir = start; isInside(root, dir); dir = dirname(dir)) {
    const cli = join(dir, 'node_modules', 'prettier', 'bin', 'prettier.cjs');
    if (existsSync(cli)) return { dir, cli };
    if (relative(root, dir) === '') break;
  }
  return null;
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

const projectDir = resolve(
  process.env.CLAUDE_PROJECT_DIR || payload?.cwd || process.cwd(),
);
const file = resolve(projectDir, filePath);
const rel = relative(projectDir, file);
if (!rel || !isInside(projectDir, file)) process.exit(0);

const prettier = findPrettierProject(projectDir, dirname(file));
if (!prettier) process.exit(0);

const result = spawnSync(
  process.execPath,
  [
    prettier.cli,
    '--write',
    '--ignore-unknown',
    '--log-level',
    'warn',
    relative(prettier.dir, file),
  ],
  { cwd: prettier.dir, encoding: 'utf8' },
);

if (result.status !== 0) {
  process.stderr.write(
    `[format] Prettier could not format ${rel}:\n${result.stderr || result.stdout || result.error}`,
  );
  process.exit(2);
}

process.exit(0);

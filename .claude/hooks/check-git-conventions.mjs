#!/usr/bin/env node
// PreToolUse hook for Bash commands. Enforces this repo's git conventions
// (Conventional Commits in English with a known scope, a 72-character limit,
// branch names, no commits on main, no merge/reset/rebase on main) using
// Claude Code features only — no husky, no commitlint.
//
// Contract: the harness pipes the hook payload as JSON on stdin. We read
// tool_input.command, and on a violation print the reason + expected format to
// stderr and exit 2 (which blocks the tool call). Anything else exits 0.
import { execSync } from 'node:child_process';

// The solution branch, or <type>/<short-description> in kebab case.
const SOLUTION_BRANCH = 'solution/fullstack-test';
const BRANCH_RE =
  /^(?:solution\/fullstack-test|(?:feat|fix|chore|refactor|test|docs)\/[a-z0-9]+(?:-[a-z0-9]+)*)$/;
const BRANCH_EXPECTED = `${SOLUTION_BRANCH}, or <type>/<short-description> with type feat, fix, chore, refactor, test or docs (e.g. feat/message-form)`;

const COMMIT_RE =
  /^(feat|fix|chore|refactor|test|docs|ci|build|perf)(?:\(([a-z0-9-]+)\))?: .+$/;
// One per area of the repository; a change that spans them goes without one.
const SCOPES = ['api', 'app', 'contracts', 'harness', 'docs'];
const MAX_COMMIT_LENGTH = 72;

const USE_M =
  'a single -m "<message>" form, e.g. git commit -m "feat(api): add fallback catalog"';

function fail(reason, expected) {
  process.stderr.write(`[git-conventions] ${reason}\n`);
  if (expected) process.stderr.write(`Expected: ${expected}\n`);
  process.exit(2);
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

// Split a command string into tokens, honoring single/double quotes and
// backslash escapes so that a message like "feat: hi there" stays one token.
function tokenize(cmd) {
  const tokens = [];
  let cur = '';
  let has = false;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (inSingle) {
      if (c === "'") inSingle = false;
      else cur += c;
    } else if (inDouble) {
      if (c === '"') inDouble = false;
      else if (c === '\\' && '"\\$`'.includes(cmd[i + 1])) cur += cmd[++i];
      else cur += c;
    } else if (c === "'") {
      inSingle = true;
      has = true;
    } else if (c === '"') {
      inDouble = true;
      has = true;
    } else if (c === '\\' && i + 1 < cmd.length) {
      cur += cmd[++i];
      has = true;
    } else if (/\s/.test(c)) {
      if (has) {
        tokens.push(cur);
        cur = '';
        has = false;
      }
    } else {
      cur += c;
      has = true;
    }
  }
  if (has) tokens.push(cur);
  return tokens;
}

// Break the token list into separate commands on shell operators.
function splitSegments(tokens) {
  const ops = new Set(['&&', '||', ';', '|', '&', '|&']);
  const segments = [];
  let cur = [];
  for (const t of tokens) {
    if (ops.has(t)) {
      if (cur.length) segments.push(cur);
      cur = [];
    } else {
      cur.push(t);
    }
  }
  if (cur.length) segments.push(cur);
  return segments;
}

function validateBranchName(name) {
  if (!name || name.startsWith('-'))
    fail('A branch name is required.', BRANCH_EXPECTED);
  if (!BRANCH_RE.test(name))
    fail(
      `Branch name "${name}" does not follow the convention.`,
      BRANCH_EXPECTED,
    );
}

function currentBranch(cwd) {
  try {
    return execSync('git rev-parse --abbrev-ref HEAD', {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

// History-rewriting / integrating commands that Claude may not run on main.
const MAIN_PROTECTED = new Set(['merge', 'reset', 'rebase']);

function checkMainProtected(sub, cwd) {
  if (currentBranch(cwd) === 'main')
    fail(
      `git ${sub} on main is not allowed for Claude: changes to main are made only by the human.`,
      `run it yourself with ! in the prompt, e.g. ! git ${sub} ...`,
    );
}

function checkCommit(args, cwd) {
  // Never commit straight onto main.
  if (currentBranch(cwd) === 'main')
    fail(
      'Direct commits on main are not allowed.',
      `switch to ${SOLUTION_BRANCH} or create a branch first (git switch -c <type>/<short-description>), then commit there`,
    );

  // Reject every message form that is not a plain -m "<message>".
  const forbidden = new Set([
    '-F',
    '--file',
    '-C',
    '--reuse-message',
    '--reedit-message',
    '-c',
    '--amend',
    '--squash',
    '--fixup',
  ]);
  for (const a of args) {
    if (
      forbidden.has(a) ||
      a.startsWith('--file=') ||
      a.startsWith('--message=') ||
      a.startsWith('--reuse-message=') ||
      a.startsWith('--fixup=') ||
      a.startsWith('--squash=')
    )
      fail('Only a plain -m message is accepted for commits.', USE_M);
  }

  const mPositions = [];
  for (let j = 0; j < args.length; j++) {
    const a = args[j];
    if (a === '-m' || a === '--message') mPositions.push(j);
    else if (/^-[a-z]*m[a-z]*$/.test(a))
      // combined or glued short flags such as -am, -ma, -mMsg
      fail('Use a standalone -m "<message>", not a combined flag.', USE_M);
  }

  if (mPositions.length === 0) fail('A commit message is required.', USE_M);
  if (mPositions.length > 1) fail('Provide exactly one -m message.', USE_M);

  const message = args[mPositions[0] + 1];
  if (message === undefined || message.startsWith('-'))
    fail('Missing message after -m.', USE_M);

  const match = COMMIT_RE.exec(message);
  if (!match)
    fail(
      `Commit message must follow Conventional Commits in English: "${message}"`,
      `${COMMIT_RE.source} (e.g. feat(api): add fallback catalog)`,
    );

  const scope = match[2];
  if (scope !== undefined && !SCOPES.includes(scope))
    fail(
      `Commit scope "${scope}" is not one of this repo's scopes.`,
      `one of ${SCOPES.join(', ')}, or no scope (e.g. chore: update dependencies)`,
    );

  if (message.length > MAX_COMMIT_LENGTH)
    fail(
      `Commit message is ${message.length} characters long: the limit is ${MAX_COMMIT_LENGTH}.`,
      'a shorter summary, e.g. feat(app): add suggestion form',
    );
}

function checkSegment(tokens, cwd) {
  const gi = tokens.indexOf('git');
  if (gi === -1) return;

  // Skip git global options, consuming the value for -C/-c.
  const rest = tokens.slice(gi + 1);
  let i = 0;
  let sub = null;
  while (i < rest.length) {
    const t = rest[i];
    if (t === '-C' || t === '-c') {
      i += 2;
      continue;
    }
    if (t.startsWith('-')) {
      i += 1;
      continue;
    }
    sub = t;
    i += 1;
    break;
  }
  const args = rest.slice(i);

  if (sub === 'commit') {
    checkCommit(args, cwd);
  } else if (MAIN_PROTECTED.has(sub)) {
    checkMainProtected(sub, cwd);
  } else if (sub === 'checkout') {
    const bi = args.findIndex((a) => a === '-b' || a === '-B');
    if (bi !== -1) validateBranchName(args[bi + 1]);
  } else if (sub === 'switch') {
    const ci = args.findIndex((a) => a === '-c' || a === '-C');
    if (ci !== -1) validateBranchName(args[ci + 1]);
  } else if (sub === 'branch') {
    // Only `git branch <name> [<start-point>]` (one or two arguments, no
    // flags) is treated as creating a branch; the first argument is the name.
    // Every other form (list, delete, --merged <ref>, ...) passes untouched.
    const noFlags = args.every((a) => !a.startsWith('-'));
    if (noFlags && (args.length === 1 || args.length === 2))
      validateBranchName(args[0]);
  }
}

const raw = await readStdin();
let payload;
try {
  payload = JSON.parse(raw);
} catch {
  process.exit(0);
}

const command = payload?.tool_input?.command;
if (typeof command !== 'string' || !command.trim()) process.exit(0);

const cwd = payload?.cwd || process.cwd();

for (const segment of splitSegments(tokenize(command))) {
  checkSegment(segment, cwd);
}

process.exit(0);

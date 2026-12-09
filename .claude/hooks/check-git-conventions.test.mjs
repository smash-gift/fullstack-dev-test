// Tests for the git-conventions PreToolUse hook. Each case pipes a hook
// payload to the script on stdin, the way the harness does, and checks the
// exit code: 0 lets the Bash call through, 2 blocks it.
//
// Run with: node --test ".claude/hooks/*.test.mjs"
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOOK = fileURLToPath(
  new URL('./check-git-conventions.mjs', import.meta.url),
);

const PASS = 0;
const BLOCK = 2;

function runHook(command, cwd) {
  return spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd }),
    encoding: 'utf8',
  });
}

// A throwaway repo with HEAD on `branch` and one commit, so that
// `git rev-parse --abbrev-ref HEAD` (used by the hook) resolves the name.
function makeRepo(branch) {
  const dir = mkdtempSync(join(tmpdir(), 'git-hook-test-'));
  const git = (...args) =>
    execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
  git('init', '-q', '-b', branch);
  git(
    '-c',
    'user.name=test',
    '-c',
    'user.email=test@example.com',
    '-c',
    'commit.gpgsign=false',
    'commit',
    '-q',
    '--allow-empty',
    '-m',
    'init',
  );
  return dir;
}

// HEAD on the solution branch.
let repo;
// HEAD on main.
let mainRepo;

before(() => {
  repo = makeRepo('solution/fullstack-test');
  mainRepo = makeRepo('main');
});

after(() => {
  rmSync(repo, { recursive: true, force: true });
  rmSync(mainRepo, { recursive: true, force: true });
});

function expectPass(command, cwd = repo) {
  const r = runHook(command, cwd);
  assert.equal(r.status, PASS, `expected pass, got stderr:\n${r.stderr}`);
}

function expectBlock(command, reason, cwd = repo) {
  const r = runHook(command, cwd);
  assert.equal(r.status, BLOCK, `expected block for: ${command}`);
  assert.match(r.stderr, reason);
}

describe('commands that are not git', () => {
  test('a plain npm command passes', () => {
    expectPass('npm run test');
  });

  test('a payload with no command passes', () => {
    expectPass('');
  });
});

describe('git branch', () => {
  test('git branch --merged main passes (query, not creation)', () => {
    expectPass('git branch --merged main');
  });

  test('git branch -a passes', () => {
    expectPass('git branch -a');
  });

  test('git branch feat/message-form passes (type/short-description)', () => {
    expectPass('git branch feat/message-form');
  });

  test('git branch solution/fullstack-test passes', () => {
    expectPass('git branch solution/fullstack-test');
  });

  test('git branch main is blocked (invalid name)', () => {
    expectBlock('git branch main', /Branch name "main"/);
  });

  test('git branch feat/message-form main passes (name + start point)', () => {
    expectPass('git branch feat/message-form main');
  });

  test('git branch Bad_Name main is blocked (invalid name + start point)', () => {
    expectBlock('git branch Bad_Name main', /Branch name "Bad_Name"/);
  });

  test('git branch solution/other is blocked (not the solution branch)', () => {
    expectBlock('git branch solution/other', /Branch name "solution\/other"/);
  });

  test('git branch wip/message-form is blocked (unknown type)', () => {
    expectBlock('git branch wip/message-form', /Branch name "wip\/message-form"/);
  });

  test('git branch feat/Message_Form is blocked (not kebab case)', () => {
    expectBlock(
      'git branch feat/Message_Form',
      /Branch name "feat\/Message_Form"/,
    );
  });

  test('git branch feat/message-form- is blocked (trailing hyphen)', () => {
    expectBlock(
      'git branch feat/message-form-',
      /Branch name "feat\/message-form-"/,
    );
  });
});

describe('git switch', () => {
  test('git switch -c Bad_Name is blocked', () => {
    expectBlock('git switch -c Bad_Name', /Branch name "Bad_Name"/);
  });

  test('git switch -c chore/docker-compose passes', () => {
    expectPass('git switch -c chore/docker-compose');
  });

  test('git switch -c with no name is blocked', () => {
    expectBlock('git switch -c', /A branch name is required/);
  });

  test('git switch main passes (no branch created)', () => {
    expectPass('git switch main');
  });
});

describe('git checkout', () => {
  test('git checkout -b fix/fallback-catalog passes', () => {
    expectPass('git checkout -b fix/fallback-catalog');
  });

  test('git checkout -b fix_fallback is blocked', () => {
    expectBlock('git checkout -b fix_fallback', /Branch name "fix_fallback"/);
  });
});

describe('git commit message', () => {
  test('an invalid message is blocked', () => {
    expectBlock('git commit -m "added stuff"', /Conventional Commits/);
  });

  test('a message without a scope passes', () => {
    expectPass('git commit -m "chore: add editorconfig"');
  });

  for (const scope of ['api', 'app', 'harness', 'docs']) {
    test(`the ${scope} scope passes`, () => {
      expectPass(`git commit -m "feat(${scope}): add something small"`);
    });
  }

  test('an unknown scope is blocked', () => {
    expectBlock(
      'git commit -m "feat(web): add suggestion form"',
      /Commit scope "web" is not one of this repo's scopes/,
    );
  });

  test('a 72-character message passes', () => {
    const message = `feat(api): ${'a'.repeat(61)}`;
    assert.equal(message.length, 72);
    expectPass(`git commit -m "${message}"`);
  });

  test('a 73-character message is blocked', () => {
    const message = `feat(api): ${'a'.repeat(62)}`;
    assert.equal(message.length, 73);
    expectBlock(`git commit -m "${message}"`, /the limit is 72/);
  });
});

describe('git commit form', () => {
  test('a commit without a message is blocked', () => {
    expectBlock('git commit', /A commit message is required/);
  });

  test('two -m messages are blocked', () => {
    expectBlock(
      'git commit -m "feat(api): add catalog" -m "more detail"',
      /exactly one -m/,
    );
  });

  test('a combined -am flag is blocked', () => {
    expectBlock('git commit -am "feat(api): add catalog"', /combined flag/);
  });

  test('--amend is blocked', () => {
    expectBlock(
      'git commit --amend -m "feat(api): add catalog"',
      /Only a plain -m/,
    );
  });

  test('a message from a file is blocked', () => {
    expectBlock('git commit -F message.txt', /Only a plain -m/);
  });

  test('a bad commit chained after git add is blocked', () => {
    expectBlock('git add -A && git commit -m "wip"', /Conventional Commits/);
  });
});

describe('main is protected', () => {
  test('a commit on main is blocked', () => {
    expectBlock(
      'git commit -m "feat(api): add catalog"',
      /Direct commits on main are not allowed/,
      mainRepo,
    );
  });

  for (const sub of ['merge', 'reset', 'rebase']) {
    test(`git ${sub} on main is blocked`, () => {
      expectBlock(
        `git ${sub} solution/fullstack-test`,
        new RegExp(`git ${sub} on main is not allowed`),
        mainRepo,
      );
    });

    test(`git ${sub} on another branch passes`, () => {
      expectPass(`git ${sub} main`);
    });
  }
});

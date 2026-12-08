// Tests for the Stop hook. Each case builds a throwaway project whose
// typecheck, lint and test npm scripts exist, pass or fail on demand, then runs
// the hook against it through CLAUDE_PROJECT_DIR.
//
// Run with: npm run test:hooks
import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOOK = fileURLToPath(new URL('./stop-checks.mjs', import.meta.url));

const ALL = ['typecheck', 'lint', 'test'];

const projects = [];

afterEach(() => {
  while (projects.length)
    rmSync(projects.pop(), { recursive: true, force: true });
});

// `scripts` lists the checks the project defines and `failing` the ones that
// fail; each failing one prints a marker naming itself so the test can find
// its output in the report. `packageJson` replaces the generated package.json
// with raw text, or leaves it out when null. `git` sets the working tree the
// hook sees: 'dirty' (a repository with untracked files, the default), 'clean'
// (everything committed) or 'none' (no repository at all).
function makeProject({
  scripts = ALL,
  failing = [],
  packageJson,
  git = 'dirty',
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'stop-hook-project-'));
  projects.push(dir);

  writeFileSync(join(dir, 'ok.js'), "console.log('all good');\n");
  writeFileSync(
    join(dir, 'fail.js'),
    'console.error(`${process.argv[2]}-FAILURE-MARKER`);\nprocess.exit(1);\n',
  );

  if (packageJson === undefined) {
    const defined = Object.fromEntries(
      scripts.map((name) => [
        name,
        failing.includes(name) ? `node fail.js ${name}` : 'node ok.js',
      ]),
    );
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name: 'stop-hook-fixture',
        private: true,
        scripts: { ...defined, 'test:hooks': 'node fail.js test:hooks' },
      }),
    );
  } else if (packageJson !== null) {
    writeFileSync(join(dir, 'package.json'), packageJson);
  }

  if (git !== 'none') {
    const run = (...args) =>
      execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
    run('init', '-q');
    if (git === 'clean') {
      run('add', '-A');
      run(
        '-c',
        'user.name=test',
        '-c',
        'user.email=test@example.com',
        '-c',
        'commit.gpgsign=false',
        'commit',
        '-q',
        '-m',
        'fixture',
      );
    }
  }
  return dir;
}

function runHook(project) {
  return spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hook_event_name: 'Stop', cwd: project }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: project },
    encoding: 'utf8',
  });
}

describe('stop-checks hook', () => {
  test('lets the turn end when typecheck, lint and tests pass', () => {
    const r = runHook(makeProject());

    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
  });

  test('blocks with exit 2 and the failing output on stderr', () => {
    const r = runHook(makeProject({ failing: ['typecheck'] }));

    assert.equal(r.status, 2);
    assert.match(r.stderr, /1 of 3 checks failed/);
    assert.match(r.stderr, /--- npm run typecheck \(exit 1\) ---/);
    assert.match(r.stderr, /typecheck-FAILURE-MARKER/);
    assert.doesNotMatch(r.stderr, /npm run lint/);
  });

  test('reports every failing check, not just the first', () => {
    const r = runHook(makeProject({ failing: ['lint', 'test'] }));

    assert.equal(r.status, 2);
    assert.match(r.stderr, /2 of 3 checks failed/);
    assert.match(r.stderr, /lint-FAILURE-MARKER/);
    assert.match(r.stderr, /test-FAILURE-MARKER/);
  });

  test('leaves out a check whose script does not exist yet', () => {
    const r = runHook(makeProject({ scripts: ['test'], failing: ['test'] }));

    assert.equal(r.status, 2);
    assert.match(r.stderr, /1 of 1 checks failed/);
    assert.match(r.stderr, /test-FAILURE-MARKER/);
    assert.doesNotMatch(r.stderr, /npm run typecheck|npm run lint/);
  });

  test('lets the turn end when no check script exists yet', () => {
    // test:hooks fails in the fixture, so a silent exit 0 also proves it is
    // not mistaken for the test script.
    const r = runHook(makeProject({ scripts: [] }));

    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
  });

  test('lets the turn end when there is no package.json yet', () => {
    const r = runHook(makeProject({ packageJson: null }));

    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
  });

  test('blocks with exit 2 when package.json is not valid JSON', () => {
    const r = runHook(makeProject({ packageJson: '{ "scripts": ' }));

    assert.equal(r.status, 2);
    assert.match(r.stderr, /package\.json is not valid JSON/);
  });

  test('skips the checks when the working tree is clean', () => {
    // Every check would fail here, so a silent exit 0 proves none of them ran.
    const r = runHook(makeProject({ failing: ALL, git: 'clean' }));

    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
  });

  test('still runs the checks outside a git repository', () => {
    const r = runHook(makeProject({ failing: ['typecheck'], git: 'none' }));

    assert.equal(r.status, 2);
    assert.match(r.stderr, /typecheck-FAILURE-MARKER/);
  });
});

// Tests for the Stop hook. Each case builds a throwaway repository with one or
// more project folders whose typecheck, lint and test npm scripts exist, pass
// or fail on demand, then runs the hook against it through CLAUDE_PROJECT_DIR.
//
// Run with: node --test ".claude/hooks/*.test.mjs"
import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOOK = fileURLToPath(new URL('./stop-checks.mjs', import.meta.url));

const ALL = ['typecheck', 'lint', 'test'];

const repos = [];

afterEach(() => {
  while (repos.length) rmSync(repos.pop(), { recursive: true, force: true });
});

// Writes a project folder. `scripts` lists the checks it defines and
// `failing` the ones that fail; each failing one prints a marker naming its
// project and script so the test can find its output in the report. The
// scripts call files of the project by relative path, so they only pass when
// run from the project's own folder. `packageJson` replaces the generated
// package.json with raw text, or leaves it out when null.
function writeProject(dir, { scripts = ALL, failing = [], packageJson } = {}) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'ok.js'), "console.log('all good');\n");
  writeFileSync(
    join(dir, 'fail.js'),
    'console.error(`${process.argv[2]}-FAILURE-MARKER`);\nprocess.exit(1);\n',
  );

  if (packageJson === undefined) {
    const name = dir.split(/[\\/]/).pop();
    const defined = Object.fromEntries(
      scripts.map((script) => [
        script,
        failing.includes(script)
          ? `node fail.js ${name}-${script}`
          : 'node ok.js',
      ]),
    );
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name,
        private: true,
        // A name that starts like a check must not be taken for it.
        scripts: { ...defined, 'test:watch': `node fail.js ${name}-watch` },
      }),
    );
  } else if (packageJson !== null) {
    writeFileSync(join(dir, 'package.json'), packageJson);
  }
}

// `projects` maps a folder name to writeProject's options. `git` sets the
// working tree the hook sees: 'dirty' (a repository with untracked files, the
// default), 'clean' (everything committed) or 'none' (no repository at all).
function makeRepo({ projects = { api: {} }, git = 'dirty' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'stop-hook-repo-'));
  repos.push(dir);
  for (const [name, options] of Object.entries(projects))
    writeProject(join(dir, name), options);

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

function runHook(repo) {
  return spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hook_event_name: 'Stop', cwd: repo }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: repo },
    encoding: 'utf8',
  });
}

describe('stop-checks hook', () => {
  test('lets the turn end when typecheck, lint and tests pass', () => {
    const r = runHook(makeRepo());

    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
  });

  test('blocks with exit 2 and the failing output on stderr', () => {
    const r = runHook(makeRepo({ projects: { api: { failing: ['typecheck'] } } }));

    assert.equal(r.status, 2);
    assert.match(r.stderr, /1 of 3 checks failed/);
    assert.match(r.stderr, /--- api: npm run typecheck \(exit 1\) ---/);
    assert.match(r.stderr, /api-typecheck-FAILURE-MARKER/);
    assert.doesNotMatch(r.stderr, /npm run lint/);
  });

  test('reports every failing check, not just the first', () => {
    const r = runHook(
      makeRepo({ projects: { api: { failing: ['lint', 'test'] } } }),
    );

    assert.equal(r.status, 2);
    assert.match(r.stderr, /2 of 3 checks failed/);
    assert.match(r.stderr, /api-lint-FAILURE-MARKER/);
    assert.match(r.stderr, /api-test-FAILURE-MARKER/);
  });

  test("runs every project's checks from its own folder", () => {
    const r = runHook(
      makeRepo({ projects: { api: {}, app: { failing: ['lint'] } } }),
    );

    assert.equal(r.status, 2);
    assert.match(r.stderr, /1 of 6 checks failed/);
    assert.match(r.stderr, /--- app: npm run lint \(exit 1\) ---/);
    assert.match(r.stderr, /app-lint-FAILURE-MARKER/);
    assert.doesNotMatch(r.stderr, /--- api:/);
  });

  test('leaves out a check whose script does not exist yet', () => {
    const r = runHook(
      makeRepo({ projects: { api: { scripts: ['test'], failing: ['test'] } } }),
    );

    assert.equal(r.status, 2);
    assert.match(r.stderr, /1 of 1 checks failed/);
    assert.match(r.stderr, /api-test-FAILURE-MARKER/);
    assert.doesNotMatch(r.stderr, /npm run typecheck|npm run lint/);
  });

  test('lets the turn end when no check script exists yet', () => {
    // test:watch fails in the fixture, so a silent exit 0 also proves it is
    // not mistaken for the test script.
    const r = runHook(makeRepo({ projects: { api: { scripts: [] } } }));

    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
  });

  test('lets the turn end when there is no project yet', () => {
    const r = runHook(makeRepo({ projects: { specs: { packageJson: null } } }));

    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
  });

  test('ignores a package.json at the root or in a hidden folder', () => {
    // Both would fail if they were run, so a silent exit 0 proves they are
    // not projects.
    const repo = makeRepo({
      projects: { '.claude': { failing: ALL }, api: {} },
    });
    writeProject(repo, { failing: ALL });

    const r = runHook(repo);

    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
  });

  test('blocks with exit 2 when a package.json is not valid JSON', () => {
    const r = runHook(
      makeRepo({ projects: { api: { packageJson: '{ "scripts": ' } } }),
    );

    assert.equal(r.status, 2);
    assert.match(r.stderr, /api\/package\.json is not valid JSON/);
  });

  test('reads a package.json saved with a UTF-8 BOM', () => {
    // npm accepts the BOM that PowerShell 5 writes, so the hook must too.
    const r = runHook(
      makeRepo({
        projects: {
          api: {
            packageJson:
              String.fromCharCode(0xfeff) +
              JSON.stringify({ scripts: { test: 'node fail.js api-test' } }),
          },
        },
      }),
    );

    assert.equal(r.status, 2);
    assert.doesNotMatch(r.stderr, /not valid JSON/);
    assert.match(r.stderr, /api-test-FAILURE-MARKER/);
  });

  test('treats a package.json with no scripts as a project with no checks', () => {
    for (const packageJson of ['{ "name": "api" }', 'null']) {
      const r = runHook(makeRepo({ projects: { api: { packageJson } } }));

      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stderr, '');
    }
  });

  test('leaves out a check whose script is blank', () => {
    const r = runHook(
      makeRepo({
        projects: {
          api: {
            packageJson: JSON.stringify({
              scripts: { typecheck: '   ', test: 'node fail.js api-test' },
            }),
          },
        },
      }),
    );

    assert.equal(r.status, 2);
    assert.match(r.stderr, /1 of 1 checks failed/);
  });

  test('sends back only the tail of a long failing output', () => {
    const repo = makeRepo({
      projects: {
        api: { packageJson: JSON.stringify({ scripts: { test: 'node long.js' } }) },
      },
    });
    writeFileSync(
      join(repo, 'api', 'long.js'),
      "for (let i = 1; i <= 200; i++) console.error('line-' + i);\nprocess.exit(1);\n",
    );

    const r = runHook(repo);

    assert.equal(r.status, 2);
    assert.match(r.stderr, /\(80 earlier lines omitted\)/);
    assert.match(r.stderr, /^line-200$/m);
    assert.doesNotMatch(r.stderr, /^line-80$/m);
  });

  test('lets the turn end when the repository folder cannot be read', () => {
    const missing = join(tmpdir(), `stop-hook-missing-${process.pid}-${Date.now()}`);

    const r = runHook(missing);

    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
  });

  test('skips the checks when the working tree is clean', () => {
    // Every check would fail here, so a silent exit 0 proves none of them ran.
    const r = runHook(
      makeRepo({ projects: { api: { failing: ALL } }, git: 'clean' }),
    );

    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
  });

  test('still runs the checks outside a git repository', () => {
    const r = runHook(
      makeRepo({ projects: { api: { failing: ['typecheck'] } }, git: 'none' }),
    );

    assert.equal(r.status, 2);
    assert.match(r.stderr, /api-typecheck-FAILURE-MARKER/);
  });
});

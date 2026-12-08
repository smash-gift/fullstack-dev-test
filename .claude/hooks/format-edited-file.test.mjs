// Tests for the PostToolUse format hook. Each case pipes an Edit/Write payload
// to the script, the way the harness does, with CLAUDE_PROJECT_DIR pointing
// at a throwaway project directory.
//
// The cases that need Prettier to run are skipped until it is installed at the
// repository root.
//
// Run with: npm run test:hooks
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOOK = fileURLToPath(
  new URL('./format-edited-file.mjs', import.meta.url),
);

// Whether `require('prettier')` resolves from the given file's folder, the
// way the hook looks it up from its own location.
function prettierResolvesFrom(file) {
  try {
    createRequire(file).resolve('prettier');
    return true;
  } catch {
    return false;
  }
}

const NEEDS_PRETTIER = {
  skip: !prettierResolvesFrom(HOOK) && 'Prettier is not installed yet',
};

let project;
let outside;

before(() => {
  project = mkdtempSync(join(tmpdir(), 'format-hook-project-'));
  outside = mkdtempSync(join(tmpdir(), 'format-hook-outside-'));
});

after(() => {
  rmSync(project, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
});

function runHook(filePath, { toolName = 'Edit', hook = HOOK } = {}) {
  return spawnSync(process.execPath, [hook], {
    input: JSON.stringify({
      tool_name: toolName,
      tool_input: { file_path: filePath },
      cwd: project,
    }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: project },
    encoding: 'utf8',
  });
}

function writeFile(dir, name, content) {
  const file = join(dir, name);
  writeFileSync(file, content);
  return file;
}

describe('format-edited-file hook', () => {
  test('formats the edited file in place', NEEDS_PRETTIER, () => {
    const file = writeFile(project, 'messy.ts', 'const   answer={a:1}\n');

    const r = runHook(file);

    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(file, 'utf8'), 'const answer = { a: 1 };\n');
  });

  test('formats a file created with Write too', NEEDS_PRETTIER, () => {
    const file = writeFile(project, 'created.ts', 'let  x=[1,2]\n');

    const r = runHook(file, { toolName: 'Write' });

    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(file, 'utf8'), 'let x = [1, 2];\n');
  });

  test('leaves a file outside the project alone', () => {
    const messy = 'const   answer={a:1}\n';
    const file = writeFile(outside, 'messy.ts', messy);

    const r = runHook(file);

    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(file, 'utf8'), messy);
  });

  test(
    'leaves a file type Prettier does not know alone',
    NEEDS_PRETTIER,
    () => {
      const content = 'some   text={not code}\n';
      const file = writeFile(project, 'notes.unknownext', content);

      const r = runHook(file);

      assert.equal(r.status, 0, r.stderr);
      assert.equal(readFileSync(file, 'utf8'), content);
    },
  );

  test('reports a syntax error to Claude with exit 2', NEEDS_PRETTIER, () => {
    const file = writeFile(project, 'broken.ts', 'const = ;\n');

    const r = runHook(file);

    assert.equal(r.status, 2);
    assert.match(r.stderr, /Prettier could not format broken\.ts/);
  });

  test('does nothing while Prettier is not installed', (t) => {
    // A copy of the hook in a folder of its own cannot see the repository's
    // node_modules, which is how it runs before Prettier is installed.
    const isolated = mkdtempSync(join(tmpdir(), 'format-hook-isolated-'));
    t.after(() => rmSync(isolated, { recursive: true, force: true }));
    const hook = join(isolated, 'format-edited-file.mjs');
    copyFileSync(HOOK, hook);
    if (prettierResolvesFrom(hook)) {
      t.skip('Prettier resolves from outside the repository');
      return;
    }
    const messy = 'const   answer={a:1}\n';
    const file = writeFile(project, 'untouched.ts', messy);

    const r = runHook(file, { hook });

    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
    assert.equal(readFileSync(file, 'utf8'), messy);
  });
});

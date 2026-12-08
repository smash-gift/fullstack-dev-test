// Tests for the PostToolUse format hook. Each case pipes an Edit/Write payload
// to the script, the way the harness does, with CLAUDE_PROJECT_DIR pointing
// at a throwaway repository that holds one project, `app`, whose
// node_modules/prettier links to a real Prettier install. The repository sits
// in a parent folder that has a Prettier of its own, which the hook must never
// use.
//
// Prettier is installed per project (gift-message-api, gift-message-app), so
// the cases that need it are skipped until one of them has run npm install.
//
// Run with: node --test ".claude/hooks/*.test.mjs"
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOOK = fileURLToPath(
  new URL('./format-edited-file.mjs', import.meta.url),
);
const REPO = join(dirname(HOOK), '..', '..');

// The Prettier package of the first project of this repository that has one.
function findInstalledPrettier() {
  for (const entry of readdirSync(REPO, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join(REPO, entry.name, 'node_modules', 'prettier');
    if (existsSync(join(dir, 'bin', 'prettier.cjs'))) return dir;
  }
  return null;
}

const INSTALLED_PRETTIER = findInstalledPrettier();
const NEEDS_PRETTIER = {
  skip: !INSTALLED_PRETTIER && 'no project has Prettier installed yet',
};

// A junction needs no admin rights on Windows and is a plain directory symlink
// elsewhere. Removing the fixture unlinks it and leaves the real install alone.
function linkPrettier(dir) {
  mkdirSync(join(dir, 'node_modules'));
  symlinkSync(
    INSTALLED_PRETTIER,
    join(dir, 'node_modules', 'prettier'),
    'junction',
  );
}

let parent;
let repo;
let app;
let outside;

before(() => {
  parent = mkdtempSync(join(tmpdir(), 'format-hook-'));
  repo = join(parent, 'repo');
  app = join(repo, 'app');
  outside = join(parent, 'outside');
  mkdirSync(join(app, 'src'), { recursive: true });
  mkdirSync(join(repo, 'specs'));
  mkdirSync(outside);
  writeFileSync(join(app, '.prettierrc.json'), '{ "singleQuote": true }\n');
  writeFileSync(join(app, '.gitignore'), 'generated/\n');
  if (INSTALLED_PRETTIER) {
    linkPrettier(app);
    linkPrettier(parent);
  }
});

after(() => {
  rmSync(parent, { recursive: true, force: true });
});

function runHook(filePath, { toolName = 'Edit', projectDir = repo } = {}) {
  return spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({
      tool_name: toolName,
      tool_input: { file_path: filePath },
      cwd: projectDir,
    }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
    encoding: 'utf8',
  });
}

function writeFile(dir, name, content) {
  const file = join(dir, name);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  return file;
}

describe('format-edited-file hook', () => {
  test(
    "formats a project's file with that project's Prettier and config",
    NEEDS_PRETTIER,
    () => {
      const file = writeFile(app, 'src/messy.ts', 'const   answer={a:"x"}\n');

      const r = runHook(file);

      assert.equal(r.status, 0, r.stderr);
      assert.equal(readFileSync(file, 'utf8'), "const answer = { a: 'x' };\n");
    },
  );

  test('formats a file created with Write too', NEEDS_PRETTIER, () => {
    const file = writeFile(app, 'src/created.ts', 'let  x=[1,2]\n');

    const r = runHook(file, { toolName: 'Write' });

    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(file, 'utf8'), 'let x = [1, 2];\n');
  });

  test("honors the project's own .gitignore", NEEDS_PRETTIER, () => {
    const messy = 'const   answer={a:1}\n';
    const file = writeFile(app, 'generated/out.ts', messy);

    const r = runHook(file);

    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(file, 'utf8'), messy);
  });

  // The parent folder has a Prettier, so a search that went past the
  // repository root would format this file.
  test('leaves a file that belongs to no project alone', () => {
    const messy = 'const   answer={a:1}\n';
    const file = writeFile(repo, 'specs/messy.ts', messy);

    const r = runHook(file);

    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
    assert.equal(readFileSync(file, 'utf8'), messy);
  });

  // Also next to the parent folder's Prettier.
  test('leaves a file outside the repository alone', () => {
    const messy = 'const   answer={a:1}\n';
    const file = writeFile(outside, 'messy.ts', messy);

    const r = runHook(file);

    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(file, 'utf8'), messy);
  });

  test(
    'matches the repository when the drive letter case differs',
    {
      skip:
        process.platform !== 'win32'
          ? 'drive letters exist only on Windows'
          : NEEDS_PRETTIER.skip,
    },
    () => {
      const letter = repo[0];
      const swapped =
        (letter === letter.toUpperCase()
          ? letter.toLowerCase()
          : letter.toUpperCase()) + repo.slice(1);
      const file = writeFile(app, 'src/drive.ts', 'let  y=[3]\n');

      const r = runHook(file, { projectDir: swapped });

      assert.equal(r.status, 0, r.stderr);
      assert.equal(readFileSync(file, 'utf8'), 'let y = [3];\n');
    },
  );

  test(
    'leaves a file type Prettier does not know alone',
    NEEDS_PRETTIER,
    () => {
      const content = 'some   text={not code}\n';
      const file = writeFile(app, 'notes.unknownext', content);

      const r = runHook(file);

      assert.equal(r.status, 0, r.stderr);
      assert.equal(readFileSync(file, 'utf8'), content);
    },
  );

  test('reports a syntax error to Claude with exit 2', NEEDS_PRETTIER, () => {
    const file = writeFile(app, 'src/broken.ts', 'const = ;\n');

    const r = runHook(file);

    assert.equal(r.status, 2);
    assert.match(
      r.stderr,
      /Prettier could not format app[\\/]src[\\/]broken\.ts/,
    );
  });

  test('ignores a payload that is not JSON or has no file path', () => {
    for (const input of ['not json', JSON.stringify({ tool_input: {} })]) {
      const r = spawnSync(process.execPath, [HOOK], {
        input,
        env: { ...process.env, CLAUDE_PROJECT_DIR: repo },
        encoding: 'utf8',
      });

      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stderr, '');
    }
  });
});

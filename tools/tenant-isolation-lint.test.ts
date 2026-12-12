import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tseslint from 'typescript-eslint';
import { ESLint } from 'eslint';
import type { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';

// Proves the tenant-isolation lint rules fire. The Admin SDK ignores Security Rules, so these
// rules (plus TenantScopedRepository) are what keeps a repository from reading outside
// tenants/{tenantId}. Most tests lint virtual files with the REAL rule config
// (eslint.tenant-isolation.cjs) and no type information, so no fixture has to exist on disk.
// A separate block goes through the repo's own eslint.config.js, so dropping the config from it
// fails a test too.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tenantIsolation = createRequire(import.meta.url)(
  '../eslint.tenant-isolation.cjs',
) as Linter.Config[];

const isolated = new ESLint({
  cwd: root,
  overrideConfigFile: true,
  overrideConfig: [
    { files: ['**/*.ts'], languageOptions: { parser: tseslint.parser } },
    ...tenantIsolation,
  ],
});
const repoConfig = new ESLint({ cwd: root });

const ADAPTER = 'backend/src/modules/suggestions/adapters/out/firestore/some-repo.ts';
const ALLOWED = 'backend/src/modules/shared/platform/firestore/tenant-scoped-repository.ts';
const ALLOWED_INT =
  'backend/src/modules/shared/platform/firestore/tenant-scoped-repository.int.test.ts';
const SIBLING_INT = 'backend/src/modules/suggestions/adapters/out/firestore/some-repo.int.test.ts';
const PLATFORM = 'backend/src/modules/shared/platform/firebase-admin.ts';
const RULES_TEST = 'firebase/rules.int.test.ts';
const RULE = 'tenant-isolation/no-raw-firestore';

async function ruleIds(code: string, filePath: string, linter: ESLint = isolated) {
  const [result] = await linter.lintText(code, { filePath: path.join(root, filePath) });
  return (result?.messages ?? []).map((m) => m.ruleId ?? `parse-error: ${m.message}`);
}

const FORBIDDEN = [
  'collection',
  'doc',
  'collectionGroup',
  'getAll',
  'runTransaction',
  // Ways back out of a reference a repository legitimately holds.
  'parent',
  'firestore',
  'listDocuments',
  'listCollections',
  'batch',
  'bulkWriter',
  'recursiveDelete',
];

describe('tenant isolation: no-raw-firestore', () => {
  it.each(FORBIDDEN)('forbids a member call to %s in backend/src', async (name) => {
    expect(await ruleIds(`db.${name}("x");`, ADAPTER)).toEqual([RULE]);
  });

  it.each(FORBIDDEN)('forbids %s when reached through a returned reference', async (name) => {
    expect(await ruleIds(`this.tenantDoc(ctx).${name};`, ADAPTER)).toEqual([RULE]);
  });

  it.each(FORBIDDEN)('forbids %s in plain JS/MJS/CJS too', async (name) => {
    for (const ext of ['js', 'mjs', 'cjs']) {
      const file = `backend/src/modules/x/adapters/out/zz.${ext}`;
      expect(await ruleIds(`db.${name}("x");`, file)).toEqual([RULE]);
    }
  });

  it('forbids chained calls (one report per hop)', async () => {
    expect(await ruleIds('this.db.collection("x").doc("y");', ADAPTER)).toEqual([RULE, RULE]);
  });

  it.each([
    ['computed string key', 'db["collection"]("x");'],
    ['computed template key', 'db[`doc`]("x");'],
    ['concatenated key', 'db["coll" + "ection"]("x");'],
    ['template with expression', 'db[`coll${"ection"}`]("x");'],
    ['detached reference', 'const c = db.collection;'],
    ['destructuring', 'const { collection } = db;'],
    ['renamed destructuring', 'const { collection: c } = db;'],
    ['destructured parameter', 'function f({ doc }: { doc: unknown }) { return doc; }'],
    ['computed destructuring key', 'const { ["runTransaction"]: t } = db;'],
    ['Reflect.get with a literal', 'Reflect.get(db, "collectionGroup");'],
    ['modular collection()', 'collection(db, "x");'],
    ['modular doc()', 'doc(db, "x");'],
    ['const string key', 'const k = "collection"; db[k]("x");'],
    ['const template key', 'const k = `doc`; db[k]("x");'],
    ['key through two consts', 'const a = "batch"; const b = a; db[b]();'],
    ['joined array key', 'db[["col", "lection"].join("")]("x");'],
    ['joined array via const', 'const k = ["run", "Transaction"].join(""); db[k](f);'],
    ['this with a computed key', 'this["batch"]();'],
  ])('forbids %s', async (_label, code) => {
    expect(await ruleIds(code, ADAPTER)).toEqual([RULE]);
  });

  it('does not flag runtime-computed keys or non-forbidden constants (documented limit)', async () => {
    const code =
      'const k = "name"; a[k]; function f(key: string) { return a[key]; } a[g()]; a[["x","y"].join("")];';
    expect(await ruleIds(code, ADAPTER)).toEqual([]);
  });

  it('names the reserved words for any object in the message', async () => {
    const [result] = await isolated.lintText('node.parent;', {
      filePath: path.join(root, ADAPTER),
    });
    expect(result?.messages[0]?.message).toMatch(/reserved in backend\/src for any object/);
    expect(result?.messages[0]?.message).toMatch(/TenantScopedRepository/);
  });

  it('lets repositories call the base class accessors', async () => {
    const code =
      'this.collection(ctx, "x"); this.docRef(ctx, "x", "id"); this.tenantDoc(ctx); ' +
      'this.collectionForTrustedTenantId(id, "x");';
    expect(await ruleIds(code, ADAPTER)).toEqual([]);
  });

  it('ignores unrelated and index-style access', async () => {
    expect(await ruleIds('list.map(f); map.get(k); a[i]; a[0]; a[`${i}`];', ADAPTER)).toEqual([]);
  });

  it('allows the raw API inside TenantScopedRepository and its own int test only', async () => {
    const code = 'db.collection("x"); db.doc("y").parent; db.batch(); db.getAll(r);';
    expect(await ruleIds(code, ALLOWED)).toEqual([]);
    expect(await ruleIds(code, ALLOWED_INT)).toEqual([]);
    expect(await ruleIds(code, SIBLING_INT)).toContain(RULE);
  });

  it('does not apply to the firebase/ rules tests (client SDK on purpose)', async () => {
    expect(await ruleIds('db.collection("x"); doc(db, "y");', RULES_TEST)).toEqual([]);
  });
});

describe('tenant isolation: cannot be disabled by comment', () => {
  const disabled = [
    ['line', 'db.collection("x"); // eslint-disable-line tenant-isolation/no-raw-firestore'],
    ['next line', '// eslint-disable-next-line tenant-isolation/no-raw-firestore\ndb.doc("x");'],
    ['block', '/* eslint-disable tenant-isolation/no-raw-firestore */\ndb.doc("x");'],
    ['blanket', '/* eslint-disable */\ndb.doc("x");'],
    ['blanket line', 'db.doc("x"); // eslint-disable-line'],
  ] as const;

  it.each(disabled)('reports a %s directive', async (_label, code) => {
    // The directive suppresses the call's own report, so the comment is what fails the lint.
    expect(await ruleIds(code, ADAPTER)).toContain(
      '@eslint-community/eslint-comments/no-restricted-disable',
    );
  });

  it('allows disabling unrelated rules', async () => {
    const code = '// eslint-disable-next-line no-console\nconsole.log(1);';
    expect(await ruleIds(code, ADAPTER)).not.toContain(
      '@eslint-community/eslint-comments/no-restricted-disable',
    );
  });
});

describe('tenant isolation: dynamic firebase-admin loading', () => {
  const DYNAMIC = 'tenant-isolation/no-dynamic-firebase-admin';

  it.each([
    ['import()', 'const m = await import("firebase-admin/firestore"); m;'],
    ['import() of the root', 'await import("firebase-admin");'],
    ['import() with a template', 'await import(`firebase-admin/app`);'],
    ['require()', 'const a = require("firebase-admin"); a;'],
    ['require() of a subpath', 'require("firebase-admin/auth");'],
  ])('forbids %s outside shared/platform', async (_label, code) => {
    expect(await ruleIds(code, ADAPTER)).toEqual([DYNAMIC]);
  });

  it('allows other packages and shared/platform', async () => {
    expect(await ruleIds('await import("zod"); require("fastify");', ADAPTER)).toEqual([]);
    expect(await ruleIds('await import("firebase-admin/app");', PLATFORM)).toEqual([]);
  });
});

describe('tenant isolation: firebase-admin value imports', () => {
  const ID = '@typescript-eslint/no-restricted-imports';

  it.each([
    ['value import', 'import { FieldValue } from "firebase-admin/firestore"; FieldValue;'],
    ['root package', 'import admin from "firebase-admin"; admin;'],
    ['namespace import', 'import * as app from "firebase-admin/app"; app;'],
  ])('forbids a %s outside shared/platform', async (_label, code) => {
    expect(await ruleIds(code, ADAPTER)).toEqual([ID]);
  });

  it('allows type-only imports anywhere', async () => {
    const code = 'import type { Firestore } from "firebase-admin/firestore"; let f: Firestore;';
    expect(await ruleIds(code, ADAPTER)).toEqual([]);
  });

  it('allows value imports inside shared/platform', async () => {
    const code = 'import { getApps } from "firebase-admin/app"; getApps();';
    expect(await ruleIds(code, PLATFORM)).toEqual([]);
  });
});

describe('tenant isolation: wired into the repo eslint.config.js', () => {
  // `.js` virtual files skip type-aware linting, so they need no tsconfig entry.
  const file = 'backend/src/modules/suggestions/adapters/out/firestore/zz-wiring.js';

  it('reports a raw Firestore call', async () => {
    expect(await ruleIds('export const f = (db) => db.collection("x");', file, repoConfig)).toEqual(
      [RULE],
    );
  });

  it('reports a disable directive', async () => {
    const code =
      'export const f = (db) => db.collection("x"); // eslint-disable-line tenant-isolation/no-raw-firestore';
    expect(await ruleIds(code, file, repoConfig)).toContain(
      '@eslint-community/eslint-comments/no-restricted-disable',
    );
  });

  it('reports a firebase-admin value import', async () => {
    const code = 'import { FieldValue } from "firebase-admin/firestore"; export { FieldValue };';
    expect(await ruleIds(code, file, repoConfig)).toEqual(['no-restricted-imports']);
  });

  it('leaves firebase/ rules tests alone', async () => {
    expect(
      await ruleIds('export const f = (db) => db.collection("x");', 'firebase/zz.js', repoConfig),
    ).toEqual([]);
  });
});

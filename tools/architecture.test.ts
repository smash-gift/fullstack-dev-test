import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cruise } from 'dependency-cruiser';
import extractTSConfig from 'dependency-cruiser/config-utl/extract-ts-config';
import type { ICruiseOptions, ICruiseResult, IConfiguration } from 'dependency-cruiser';
import { describe, expect, it } from 'vitest';

// Architecture test: proves that every rule in .dependency-cruiser.cjs actually fires.
// A gate that has never failed is not a gate, so each rule has a deliberate violation under
// tools/depcruise-fixtures/violations (kept outside the shipped source tree) and a valid
// twin tree guards against false positives.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixtures = path.join(root, 'tools', 'depcruise-fixtures');
const config = createRequire(import.meta.url)('../.dependency-cruiser.cjs') as IConfiguration;

type Workspace = 'backend' | 'web';

/**
 * Cruises one workspace the way the npm scripts do: same config file, the workspace's own
 * tsconfig (passed both as the file name and parsed as the transpile option, exactly like the
 * depcruise CLI), and `baseDir` standing in for the repo root.
 */
async function cruiseWorkspace(baseDir: string, workspace: Workspace): Promise<ICruiseResult> {
  const tsConfigFileName = path.join(root, workspace, 'tsconfig.json');
  const options: ICruiseOptions = {
    ...config.options,
    // Without this the API silently ignores the rule set and reports no violations.
    validate: true,
    ruleSet: { forbidden: config.forbidden, allowed: config.allowed },
    baseDir,
    tsConfig: { fileName: tsConfigFileName },
  };
  const result = await cruise(
    [`${workspace}/src`],
    options,
    {},
    {
      tsConfig: extractTSConfig(tsConfigFileName),
    },
  );
  if (typeof result.output === 'string') throw new Error('expected an object result');
  return result.output;
}

/** Violations of both workspaces; web follows imports into backend, so duplicates are merged. */
async function violations(baseDir: string, severity: 'error' | 'warn'): Promise<string[]> {
  const outputs = await Promise.all([
    cruiseWorkspace(baseDir, 'backend'),
    cruiseWorkspace(baseDir, 'web'),
  ]);
  const lines = outputs.flatMap((output) =>
    output.summary.violations
      .filter((v) => v.rule.severity === severity)
      // The infra-package fixtures import packages that may or may not be installed yet (the
      // backend adds them over time), so their resolution noise is dropped.
      .filter(
        (v) =>
          !(
            ['not-to-unresolvable', 'not-to-unlisted'].includes(v.rule.name) &&
            v.from.includes('imports-npm-')
          ),
      )
      .map((v) => {
        // npm targets are cut at the package folder: the entry file differs between versions.
        const cut = v.to
          .replace(/^(\.\.\/)+/, '')
          .replace(/(node_modules\/(@[^/]+\/)?[^/]+)\/.*$/, '$1');
        // imports-npm-* fixtures name a package that may or may not be installed: bare name when
        // unresolved, node_modules/<name> once a workspace depends on it. Normalize to the bare name.
        const to = v.from.includes('imports-npm-') ? cut.replace(/^node_modules\//, '') : cut;
        return `${v.rule.name} | ${v.from} -> ${to}`;
      }),
  );
  return [...new Set(lines)].sort();
}

const B = 'backend/src/modules';

describe('architecture rules (dependency-cruiser)', () => {
  it('flags every deliberate violation, and nothing else', async () => {
    const expected = [
      `adapters-in-not-out | ${B}/alpha/adapters/in/controller.ts -> ${B}/alpha/adapters/out/repo.ts`,
      `adapters-out-only-ports | ${B}/alpha/adapters/out/uses-service.ts -> ${B}/alpha/application/use-case.ts`,
      'bff-server-only-from-route-handlers | web/src/features/a/uses-server.ts -> web/src/shared/server/api-client.ts',
      `composition-root-only | backend/src/util.ts -> ${B}/beta/domain/secret.ts`,
      `core-is-pure | ${B}/alpha/application/imports-npm-cockatiel.ts -> cockatiel`,
      `core-is-pure | ${B}/alpha/application/imports-npm-fastify-cors.ts -> @fastify/cors`,
      `core-is-pure | ${B}/alpha/application/imports-npm-fastify.ts -> fastify`,
      `core-is-pure | ${B}/alpha/application/imports-npm-firebase-admin.ts -> firebase-admin`,
      `core-is-pure | ${B}/alpha/application/imports-npm-firebase-app.ts -> @firebase/app`,
      `core-is-pure | ${B}/alpha/application/imports-npm-firebase.ts -> firebase`,
      `core-is-pure | ${B}/alpha/application/imports-npm-google-cloud-firestore.ts -> @google-cloud/firestore`,
      `core-is-pure | ${B}/alpha/application/imports-npm-google-genai.ts -> @google/genai`,
      `core-is-pure | ${B}/alpha/application/imports-npm-ioredis.ts -> ioredis`,
      `core-is-pure | ${B}/alpha/application/imports-npm-pino.ts -> pino`,
      `core-is-pure | ${B}/alpha/application/imports-npm-redis.ts -> redis`,
      `core-is-pure | ${B}/alpha/application/imports-platform.ts -> ${B}/shared/platform/firestore.ts`,
      `core-is-pure | ${B}/alpha/domain/imports-adapter.ts -> ${B}/alpha/adapters/out/repo.ts`,
      `core-is-pure | ${B}/shared/kernel/imports-npm-fastify.ts -> fastify`,
      `core-is-pure | ${B}/shared/kernel/imports-platform.ts -> ${B}/shared/platform/firestore.ts`,
      `core-never-reaches-adapters | ${B}/alpha/application/imports-platform.ts -> ${B}/shared/platform/firestore.ts`,
      `core-never-reaches-adapters | ${B}/alpha/domain/imports-adapter.ts -> ${B}/alpha/adapters/out/repo.ts`,
      `core-never-reaches-adapters | ${B}/alpha/domain/transitive.ts -> ${B}/epsilon/adapters/out/leaky.ts`,
      `core-no-node-builtins | ${B}/alpha/application/imports-node-core.ts -> crypto`,
      `core-no-node-builtins | ${B}/shared/kernel/imports-node-core.ts -> fs`,
      `domain-independent | ${B}/alpha/domain/imports-application.ts -> ${B}/alpha/application/use-case.ts`,
      `feature-components-presentational | web/src/features/a/components/uses-api.ts -> web/src/features/a/api.ts`,
      `feature-components-presentational | web/src/features/a/components/uses-client.ts -> web/src/shared/lib/api-client/index.ts`,
      `feature-components-presentational | web/src/features/a/components/uses-hook.ts -> web/src/features/a/hooks/use-a.ts`,
      `feature-components-presentational | web/src/features/a/components/uses-other-feature.ts -> web/src/features/b/index.ts`,
      `feature-public-api | web/src/features/a/deep.ts -> web/src/features/b/internal/x.ts`,
      `feature-public-api-outside | web/src/app/page.ts -> web/src/features/b/internal/x.ts`,
      `kernel-is-pure | ${B}/shared/kernel/bad.ts -> ${B}/alpha/index.ts`,
      `kernel-is-pure | ${B}/shared/kernel/imports-platform.ts -> ${B}/shared/platform/firestore.ts`,
      `module-public-api | ${B}/alpha/application/deep-import.ts -> ${B}/beta/domain/secret.ts`,
      `module-public-api | ${B}/alpha/application/kernel-deep.ts -> ${B}/shared/kernel/result.ts`,
      // A cycle is reported once per cycle (deduplicated by dependency-cruiser).
      `no-circular | ${B}/delta/index.ts -> ${B}/gamma/index.ts`,
      `not-to-dev-dep | ${B}/beta/adapters/out/devdep.ts -> node_modules/vitest`,
      `not-to-dev-dep | web/src/features/a/devdep.ts -> node_modules/vitest`,
      `not-to-unlisted | ${B}/beta/adapters/out/unlisted.ts -> node_modules/typescript`,
      `not-to-unlisted | web/src/features/a/unlisted.ts -> node_modules/typescript`,
      `not-to-unresolvable | ${B}/alpha/application/missing.ts -> ./nope.js`,
      `platform-only-kernel | ${B}/shared/platform/imports-module.ts -> ${B}/alpha/index.ts`,
      `web-no-backend | web/src/features/a/uses-backend.ts -> ${B}/shared/kernel/index.ts`,
    ];
    expect(await violations(path.join(fixtures, 'violations'), 'error')).toEqual(expected);
  });

  it('accepts a correctly layered tree (no false positives, no orphan warnings)', async () => {
    const valid = path.join(fixtures, 'valid');
    expect(await violations(valid, 'error')).toEqual([]);
    expect(await violations(valid, 'warn')).toEqual([]);
  });

  it('the real sources have zero violations', async () => {
    expect(await violations(root, 'error')).toEqual([]);
    const out = await cruiseWorkspace(root, 'backend');
    expect(out.summary.totalCruised).toBeGreaterThan(0);
    // Two full cruises of a growing tree: the 5 s default is too tight and flaked once Redis
    // adapters landed.
  }, 30_000);
});

// Every module that holds server secrets or the API client must start with `import 'server-only'`,
// which turns an import from a client component into a build error. depcruise cannot see this
// (it is a side-effect import of a package), so it is checked here.
const SERVER_ONLY_IMPORT = /^import 'server-only';$/;

/** True when the first statement (ignoring blank lines and comments) is `import 'server-only'`. */
export function startsWithServerOnly(source: string): boolean {
  let inBlock = false;
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    if (inBlock) {
      inBlock = !line.includes('*/');
      continue;
    }
    if (line === '' || line.startsWith('//')) continue;
    if (line.startsWith('/*')) {
      inBlock = !line.includes('*/');
      continue;
    }
    return SERVER_ONLY_IMPORT.test(line);
  }
  return false;
}

function serverModules(dir: string): string[] {
  return readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return entry.name === 'testing' ? [] : serverModules(rel);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [rel] : [];
  });
}

describe("import 'server-only' gate", () => {
  it('recognises the guard and its absence', () => {
    expect(startsWithServerOnly("import 'server-only';\nimport x from 'y';")).toBe(true);
    expect(startsWithServerOnly("// why\n\nimport 'server-only';")).toBe(true);
    expect(startsWithServerOnly("import x from 'y';\nimport 'server-only';")).toBe(false);
    expect(startsWithServerOnly('export const a = 1;')).toBe(false);
    expect(startsWithServerOnly('')).toBe(false);
  });

  it('is the first statement of every server-only module', () => {
    const files = [
      ...serverModules('web/src/shared/server'),
      'web/src/shared/config/server-env.ts',
    ];
    expect(files.length).toBeGreaterThan(5);
    const missing = files.filter(
      (f) => !startsWithServerOnly(readFileSync(path.join(root, f), 'utf8')),
    );
    expect(missing).toEqual([]);
  });
});

// Architecture gate for the modular monolith (design: hexagonal modules, see docs/superpowers/specs).
// Every rule is severity "error" and is proven by a deliberate violation in
// tools/depcruise-fixtures (see tools/architecture.test.ts). Do not add a rule without a fixture.
//
// Path conventions (paths are relative to the repo root, or to the fixture tree when testing):
//   backend/src/modules/<module>/{domain,application,application/ports,adapters/in,adapters/out,index.ts}
//   backend/src/modules/shared/kernel     pure building blocks (types, ports like Clock/IdGenerator,
//                                         errors, Result), importable by anyone via index.ts
//   backend/src/modules/shared/platform   Firestore/Redis/Firebase clients, adapters + root only
//   backend/src/main.ts, app.ts, composition/, scripts/ composition root, may import anything
//
// Convention that makes the rules below sound: a module's index.ts exports ONLY domain and
// application (use cases, DTOs, ports). Adapters are never re-exported; the composition root
// imports them directly. If an index.ts leaked an adapter, core-never-reaches-adapters would
// catch the transitive path domain/application -> other module's index.ts -> adapter.
//
// A "unit" is a module (alpha) or a shared package (shared/kernel, shared/platform).
const UNIT = '(shared/[^/]+|[^/]+)';
const MODULES = '^backend/src/modules/';

// Code that is allowed to see infrastructure on purpose (tests, contract tests, fakes). The core
// rules exclude it: a contract test legitimately imports an adapter together with its fake.
const TEST_FILES = '(\\.(test|spec|int\\.test|contract)\\.[cm]?[jt]sx?$|/testing/|/__tests__/)';

// The core: domain + application of every module, and the kernel (which only declares ports such
// as Clock/IdGenerator; their implementations live in platform/adapters).
const CORE = `${MODULES}([^/]+/(domain|application)|shared/kernel)/`;

// Infrastructure libraries the core must never see, so that swapping Fastify/Firestore/Redis/
// Gemini stays an adapter-only change. Matched against the module name too, because a package
// that is not installed yet resolves to its bare name.
const INFRA_PACKAGES =
  '(^|node_modules/)(fastify|@fastify/[^/]+|@google/genai|@google-cloud/[^/]+|@firebase/[^/]+|firebase-admin|firebase|ioredis|redis|cockatiel|pino)(/|$)';

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'module-public-api',
      comment:
        'A module is only reachable through its index.ts. Deep imports couple modules to each ' +
        "other's internals and make later extraction into a service impossible. Also applies to " +
        'shared/kernel.',
      severity: 'error',
      from: { path: `${MODULES}${UNIT}/` },
      to: {
        path: `${MODULES}${UNIT}/`,
        // $1 is the unit of the importing file: same-unit imports are free, other units only via index.ts.
        pathNot: [
          `${MODULES}$1/`,
          `${MODULES}${UNIT}/index\\.ts$`,
          // shared/platform has no facade on purpose: it is a bag of infrastructure clients that
          // adapters and the composition root import directly (core-is-pure keeps everyone else out).
          `${MODULES}shared/platform/`,
        ],
      },
    },
    {
      name: 'composition-root-only',
      comment:
        'Only the composition root (main.ts, app.ts, composition/, scripts/) may deep-import module internals ' +
        '(adapters) to wire them together. Any other file outside modules/ goes through index.ts, ' +
        'otherwise wiring logic leaks all over the codebase. Tests of the root are exempt.',
      severity: 'error',
      from: {
        path: '^backend/src/',
        pathNot: [`^backend/src/(modules/|main\\.ts$|app\\.ts$|composition/|scripts/)`, TEST_FILES],
      },
      to: {
        path: `${MODULES}${UNIT}/`,
        pathNot: `${MODULES}${UNIT}/index\\.ts$`,
      },
    },
    {
      name: 'core-is-pure',
      comment:
        'domain/, application/ and the kernel depend on ports only: no adapters, no ' +
        'shared/platform and no infrastructure libraries. Keeps business rules testable without ' +
        'Fastify, Firestore, Redis or Gemini.',
      severity: 'error',
      from: { path: CORE, pathNot: TEST_FILES },
      to: {
        path: [`${MODULES}[^/]+/adapters/`, `${MODULES}shared/platform/`, INFRA_PACKAGES],
      },
    },
    {
      name: 'core-no-node-builtins',
      comment:
        'Node core modules (fs, crypto, node:*) are I/O or environment: the core declares a port ' +
        '(Clock, IdGenerator) and an adapter/platform implements it with the Node API.',
      severity: 'error',
      from: { path: CORE, pathNot: TEST_FILES },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'core-never-reaches-adapters',
      comment:
        'Transitive version of core-is-pure: domain/application must not reach an adapter or ' +
        'shared/platform through ANY chain of imports, e.g. via another module whose index.ts ' +
        're-exports an adapter. A module index.ts exports domain + application only.',
      severity: 'error',
      from: { path: `${MODULES}[^/]+/(domain|application)/`, pathNot: TEST_FILES },
      to: {
        path: [`${MODULES}[^/]+/adapters/`, `${MODULES}shared/platform/`],
        reachable: true,
      },
    },
    {
      name: 'domain-independent',
      comment:
        'domain is the innermost layer and must not depend on application (ports live in ' +
        'application/ports).',
      severity: 'error',
      from: { path: `${MODULES}[^/]+/domain/` },
      to: { path: `${MODULES}[^/]+/application/` },
    },
    {
      name: 'adapters-in-not-out',
      comment:
        'Inbound adapters (HTTP) talk to application use cases; outbound adapters are injected by ' +
        'the composition root. A direct in -> out import bypasses the ports.',
      severity: 'error',
      from: { path: `${MODULES}[^/]+/adapters/in/` },
      to: { path: `${MODULES}[^/]+/adapters/out/` },
    },
    {
      name: 'adapters-out-only-ports',
      comment:
        'Outbound adapters implement ports; they may use domain and application/ports but never ' +
        'the use cases, or the dependency arrow would point from infrastructure into the core ' +
        'logic it is supposed to serve.',
      severity: 'error',
      from: { path: `${MODULES}([^/]+)/adapters/out/` },
      to: {
        path: `${MODULES}$1/application/`,
        pathNot: `${MODULES}$1/application/ports/`,
      },
    },
    {
      name: 'platform-only-kernel',
      comment:
        'shared/platform is the lowest infrastructure layer: among the modules it may use the ' +
        'kernel only, otherwise infrastructure would depend on features.',
      severity: 'error',
      from: { path: `${MODULES}shared/platform/` },
      to: {
        path: MODULES,
        pathNot: [`${MODULES}shared/platform/`, `${MODULES}shared/kernel/`],
      },
    },
    {
      name: 'kernel-is-pure',
      comment:
        'shared/kernel is importable by everyone, so it must depend on nothing of ours (no feature ' +
        'module, no platform); otherwise every module would inherit that dependency (and cycles). ' +
        'Infrastructure packages and Node core are covered by core-is-pure / core-no-node-builtins.',
      severity: 'error',
      from: { path: `${MODULES}shared/kernel/` },
      to: { path: MODULES, pathNot: `${MODULES}shared/kernel/` },
    },
    {
      name: 'no-circular',
      comment: 'Cycles make modules impossible to reason about, test or extract in isolation.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'feature-public-api',
      comment:
        'web features are only reachable through features/<name>/index.ts, same reasoning as ' +
        'backend modules.',
      severity: 'error',
      from: { path: '^web/src/features/([^/]+)/' },
      to: {
        path: '^web/src/features/[^/]+/',
        pathNot: ['^web/src/features/$1/', '^web/src/features/[^/]+/index\\.tsx?$'],
      },
    },
    {
      name: 'feature-public-api-outside',
      comment:
        'Same as feature-public-api for code outside features/ (app routes, shared UI): it also ' +
        'consumes a feature through its index.ts only.',
      severity: 'error',
      from: { path: '^web/src/', pathNot: '^web/src/features/' },
      to: {
        path: '^web/src/features/[^/]+/',
        pathNot: '^web/src/features/[^/]+/index\\.tsx?$',
      },
    },
    {
      name: 'feature-components-presentational',
      comment:
        'Container/Presentational split: features/<name>/components are pure presentation (props in, ' +
        'events out). Data access (hooks/, api.ts) is wired by the container in hooks/ and index.ts; a ' +
        'component that imports them cannot be tested or reused without the data layer.',
      severity: 'error',
      from: { path: '^web/src/features/[^/]+/components/' },
      to: {
        path: [
          '^web/src/features/[^/]+/(hooks/|api(/|\\.[cm]?[jt]sx?$))',
          // The data-fetching client: a component receives data through props, never fetches.
          '^web/src/shared/lib/api-client/',
          // Another feature's index.ts re-exports its hooks; components compose through props.
          '^web/src/features/[^/]+/index\\.tsx?$',
        ],
      },
    },
    {
      name: 'bff-server-only-from-route-handlers',
      comment:
        'web/src/shared/server holds the API client, the session credential handling and the ' +
        'forwarded-header logic of the BFF. Only the Route Handlers under web/src/app/api (and the ' +
        'server module itself, tests included) may import it: anything else, a component or a ' +
        'feature, would pull the API URL and the session cookie into code that can reach the ' +
        "browser bundle. Every module there also starts with import 'server-only', so the Next.js " +
        'build rejects a client import even if this rule were bypassed.',
      severity: 'error',
      from: { path: '^web/src/', pathNot: ['^web/src/app/api/', '^web/src/shared/server/'] },
      to: { path: '^web/src/shared/server/' },
    },
    {
      name: 'web-no-backend',
      comment:
        'The web app and the backend only meet over HTTP; sharing code by import would couple the ' +
        'deployables.',
      severity: 'error',
      from: { path: '^web/src/' },
      to: { path: '^backend/' },
    },
    {
      name: 'not-to-unresolvable',
      comment: 'An import that cannot be resolved is a typo or a missing dependency.',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'not-to-dev-dep',
      comment:
        'Production code must not import devDependencies; they are absent from the runtime image. ' +
        'Needs combinedDependencies (below) so the root devDependencies are visible from the ' +
        'workspace packages.',
      severity: 'error',
      from: { path: '^(backend|web)/src/', pathNot: TEST_FILES },
      to: {
        dependencyTypes: ['npm-dev'],
        // `firebase` (client SDK) is a root devDependency because the root rules integration test
        // imports it, AND a real dependency of web (features/auth). combinedDependencies lets the
        // root devDependencies win, so without this exception the web import would be flagged.
        // Scoped to that one package; every other devDependency stays forbidden in production code.
        pathNot: '^node_modules/firebase/',
      },
    },
    {
      name: 'not-to-unlisted',
      comment:
        'Every imported package must be declared in a package.json (workspace or root). A package ' +
        'that only works because it happens to sit in node_modules breaks in a clean install.',
      severity: 'error',
      from: { path: '^(backend|web)/src/' },
      to: { dependencyTypes: ['npm-no-pkg', 'npm-unknown'] },
    },
    {
      name: 'no-orphans',
      comment:
        'Hygiene only (warning): a file nothing imports is probably dead code. Public APIs ' +
        '(index.ts), tests, composition roots/scripts, declaration files and Next.js ' +
        'convention files are legitimately unreferenced.',
      severity: 'warn',
      from: {
        orphan: true,
        pathNot: [
          TEST_FILES,
          '(^|/)index\\.ts$',
          '\\.d\\.ts$',
          '^backend/src/(main|app)\\.ts$',
          '^backend/src/(scripts|composition)/',
          // Next.js loads these by file convention, nothing imports them.
          '^web/src/app/.*(page|layout|route|loading|error|not-found|template)\\.tsx?$',
          '^web/src/(middleware|proxy|instrumentation)\\.ts$',
        ],
      },
      to: {},
    },
  ],
  options: {
    // Merges the package.json files between a source file and the repo root. Without it, a file in
    // backend/src only sees backend/package.json, so a root devDependency (vitest) would be
    // classified "npm-no-pkg" instead of "npm-dev" and not-to-dev-dep would never fire.
    combinedDependencies: true,
    // The tsconfig is passed per workspace by the caller (--ts-config), because backend uses
    // NodeNext and web will get Next.js path aliases (see package.json scripts and the
    // architecture test).
    // Never walk into node_modules: we only care that a package is imported, not its internals.
    doNotFollow: { path: 'node_modules' },
    // Packages with subpath exports (firebase-admin/app, firebase-admin/firestore) resolve only
    // with explicit conditions; without them every such import is reported as unresolvable.
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
    moduleSystems: ['es6', 'cjs'],
    tsPreCompilationDeps: true,
  },
};

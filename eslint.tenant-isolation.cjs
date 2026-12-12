// Tenant-isolation lint rules. The Firebase Admin SDK ignores Security Rules, so isolation is
// enforced in code: only TenantScopedRepository may build Firestore references, and it only
// builds tenants/{tenantId}/... paths. Every other file in backend/src must go through it.
// Proven by tools/tenant-isolation-lint.test.ts (one fixture per forbidden name and evasion).
//
// A .cjs file so both eslint.config.js and the vitest test load the very same config.
//
// Why a local plugin rule and not `no-restricted-syntax`: that rule has a single option array,
// so any later config block that sets it replaces ours silently, and switching it off for the
// base class would also switch off every unrelated restriction. A dedicated rule id has neither
// problem.

const eslintComments = require('@eslint-community/eslint-plugin-eslint-comments');
const tseslint = require('typescript-eslint');

// Raw API that builds a reference, plus every way back out of a reference we legitimately hold:
// `tenantDoc(ctx).parent.get()`, `ref.firestore.listCollections()` and friends would reach other
// tenants without ever calling `collection()` again.
const FORBIDDEN = new Set([
  'collection',
  'doc',
  'collectionGroup',
  'getAll',
  'runTransaction',
  'parent',
  'firestore',
  'listDocuments',
  'listCollections',
  'batch',
  'bulkWriter',
  'recursiveDelete',
]);

// The rule is purely syntactic: it cannot tell a Firestore reference from any other object, so
// these names are reserved in backend/src for EVERY object. Unrelated code (`node.parent`, a local
// `batch()` helper) has to use another name.
const message = (name) =>
  `"${name}" is reserved in backend/src for any object, because it is the raw Firestore API and ` +
  'can leave tenants/{tenantId}. If this is unrelated code, rename it; if it is Firestore, ' +
  'extend TenantScopedRepository and use this.collection / this.docRef / this.tenantDoc (a ' +
  'transaction or batch needs a tenant-scoped helper there).';

const isStringish = (node) =>
  (node.type === 'Literal' && typeof node.value === 'string') || node.type === 'TemplateLiteral';

/**
 * The name a computed key resolves to: a string when it is statically known, `UNRESOLVABLE` when
 * it is built from string pieces (cannot be proven safe, so it is reported), `null` when it is
 * not a string construction at all (array index, plain variable).
 *
 * Known limit, on purpose: an identifier is followed only to a `const` with a literal/template
 * initializer (`const k = 'collection'; db[k]`) and `['col', 'lection'].join('')` is folded.
 * Anything computed at runtime (`db[someParam]`, `db[fn()]`) is NOT flagged: flagging every
 * identifier key would also reject ordinary array/map indexing. Repositories get no raw
 * reference to index into anyway, so this is defence in depth, not the main barrier.
 */
const UNRESOLVABLE = Symbol('unresolvable');
const MAX_DEPTH = 5;

function constInitializer(identifier, scope) {
  for (let s = scope; s; s = s.upper) {
    const variable = s.set.get(identifier.name);
    if (!variable) continue;
    const def = variable.defs[0];
    if (
      def?.type === 'Variable' &&
      def.parent.kind === 'const' &&
      def.node.id.type === 'Identifier'
    ) {
      return def.node.init;
    }
    return null;
  }
  return null;
}

function staticKey(node, scope, depth = 0) {
  if (depth > MAX_DEPTH) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'Identifier') {
    const init = constInitializer(node, scope);
    return init ? staticKey(init, scope, depth + 1) : null;
  }
  if (node.type === 'TemplateLiteral') {
    if (node.expressions.length === 0) return node.quasis[0].value.cooked ?? null;
    // `${i}` alone is an index; `coll${x}` has literal text that can assemble a forbidden name.
    return node.quasis.some((q) => q.value.cooked !== '') ? UNRESOLVABLE : null;
  }
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    return isStringish(node.left) || isStringish(node.right) ? UNRESOLVABLE : null;
  }
  if (
    node.type === 'CallExpression' &&
    node.callee.type === 'MemberExpression' &&
    !node.callee.computed &&
    node.callee.property.name === 'join' &&
    node.callee.object.type === 'ArrayExpression'
  ) {
    const parts = node.callee.object.elements.map((el) =>
      el && el.type !== 'SpreadElement' ? staticKey(el, scope, depth + 1) : null,
    );
    const separator = node.arguments[0] ? staticKey(node.arguments[0], scope, depth + 1) : ',';
    if (parts.some((p) => typeof p !== 'string') || typeof separator !== 'string') {
      return UNRESOLVABLE;
    }
    return parts.join(separator);
  }
  return null;
}

const noRawFirestore = {
  meta: { type: 'problem', schema: [], messages: { forbidden: '{{ text }}' } },
  create(context) {
    const report = (node, name) =>
      context.report({ node, messageId: 'forbidden', data: { text: message(name) } });
    const check = (node, key) => {
      if (key === UNRESOLVABLE) report(node, '<computed key>');
      else if (typeof key === 'string' && FORBIDDEN.has(key)) report(node, key);
    };
    return {
      MemberExpression(node) {
        if (node.property.type === 'PrivateIdentifier') return;
        if (!node.computed) {
          // `this.collection(...)` is the base class accessor subclasses are meant to call.
          if (node.object.type === 'ThisExpression') return;
          check(node, node.property.name);
          return;
        }
        check(node, staticKey(node.property, context.sourceCode.getScope(node)));
      },
      // const { collection } = db, { collection: c } = db, function f({ doc }) {}
      Property(node) {
        if (node.parent.type !== 'ObjectPattern') return;
        if (node.computed) check(node, staticKey(node.key, context.sourceCode.getScope(node)));
        else check(node, node.key.type === 'Identifier' ? node.key.name : node.key.value);
      },
      CallExpression(node) {
        const { callee } = node;
        // Modular style: collection(db, ...), doc(db, ...).
        if (callee.type === 'Identifier') check(node, callee.name);
        // Reflect.get(db, "collection") dodges member syntax.
        if (callee.type === 'MemberExpression' && callee.object.type === 'Identifier') {
          if (callee.object.name === 'Reflect' && node.arguments[1]) {
            check(node, staticKey(node.arguments[1], context.sourceCode.getScope(node)));
          }
        }
      },
    };
  },
};

const FIREBASE_ADMIN = /^firebase-admin(\/|$)/;

// import('firebase-admin/firestore') and require('firebase-admin') dodge the static
// no-restricted-imports rule, so they get their own check. Same scope: shared/platform only.
const noDynamicFirebaseAdmin = {
  meta: { type: 'problem', schema: [], messages: { forbidden: '{{ text }}' } },
  create(context) {
    const text =
      'firebase-admin may only be loaded inside shared/platform (static `import type` is fine ' +
      'elsewhere). A loaded SDK would let a repository build its own references.';
    const report = (node, source) => {
      if (source?.type === 'Literal' && typeof source.value === 'string') {
        if (FIREBASE_ADMIN.test(source.value)) {
          context.report({ node, messageId: 'forbidden', data: { text } });
        }
      } else if (source?.type === 'TemplateLiteral' && source.expressions.length === 0) {
        if (FIREBASE_ADMIN.test(source.quasis[0].value.cooked ?? '')) {
          context.report({ node, messageId: 'forbidden', data: { text } });
        }
      }
    };
    return {
      ImportExpression: (node) => report(node, node.source),
      CallExpression(node) {
        if (node.callee.type === 'Identifier' && node.callee.name === 'require') {
          report(node, node.arguments[0]);
        }
      },
    };
  },
};

const plugin = {
  rules: {
    'no-raw-firestore': noRawFirestore,
    'no-dynamic-firebase-admin': noDynamicFirebaseAdmin,
  },
};

const SOURCES = 'backend/src/**/*.{ts,tsx,mts,cts,js,mjs,cjs}';
const TS_SOURCES = 'backend/src/**/*.{ts,tsx,mts,cts}';
const JS_SOURCES = 'backend/src/**/*.{js,mjs,cjs}';
const PLATFORM = 'backend/src/modules/shared/platform/**';

const firebaseAdminImports = {
  patterns: [
    {
      group: ['firebase-admin', 'firebase-admin/*'],
      message:
        'Value imports from firebase-admin belong to shared/platform (clients live there). ' +
        'Elsewhere only `import type` is allowed: with a value in hand a repository could build ' +
        'its own references.',
    },
  ],
};

module.exports = [
  {
    // firebase/** (rules tests) uses the client SDK on purpose and is outside this scope.
    files: [SOURCES],
    plugins: { 'tenant-isolation': plugin, '@eslint-community/eslint-comments': eslintComments },
    rules: {
      'tenant-isolation/no-raw-firestore': 'error',
      'tenant-isolation/no-dynamic-firebase-admin': 'error',
      // The rule must not be silenceable: adding a tenant-scoped helper to the base class is the
      // way out, never a disable comment. A bare `eslint-disable` (all rules) is reported too.
      '@eslint-community/eslint-comments/no-restricted-disable': ['error', 'tenant-isolation/*'],
    },
  },
  {
    files: [TS_SOURCES],
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: firebaseAdminImports.patterns.map((p) => ({ ...p, allowTypeImports: true })),
        },
      ],
    },
  },
  {
    files: [JS_SOURCES],
    // Plain JS has no type imports, so the core rule is enough.
    rules: { 'no-restricted-imports': ['error', firebaseAdminImports] },
  },
  {
    files: [PLATFORM],
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      'tenant-isolation/no-dynamic-firebase-admin': 'off',
      '@typescript-eslint/no-restricted-imports': 'off',
      'no-restricted-imports': 'off',
    },
  },
  {
    // The one place allowed to touch the raw API, plus the integration test that reads the
    // physical layout back with the raw SDK to prove where the repository really wrote. A
    // sibling *.int.test.ts elsewhere is NOT exempt.
    files: [
      'backend/src/modules/shared/platform/firestore/tenant-scoped-repository.ts',
      'backend/src/modules/shared/platform/firestore/tenant-scoped-repository.int.test.ts',
    ],
    rules: { 'tenant-isolation/no-raw-firestore': 'off' },
  },
];

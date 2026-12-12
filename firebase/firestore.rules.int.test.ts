import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Single place that bridges the context to the modular SDK types: rules-unit-testing declares
// ctx.firestore() with its own Firestore type, whose type differs from the modular SDK although it is the same
// instance at runtime, hence the cast.
const db = (ctx: RulesTestContext): Firestore => ctx.firestore() as unknown as Firestore;

const SEEDED = 'tenants/acme/suggestions/s1';

let env: RulesTestEnvironment;

beforeAll(async () => {
  // No host/port here: `firebase emulators:exec` exports FIRESTORE_EMULATOR_HOST and the library
  // reads it, so firebase.json stays the single source of truth for ports. The demo- project id
  // keeps the emulator fully offline.
  env = await initializeTestEnvironment({
    projectId: 'demo-smash',
    // Resolved from this file, not the cwd, so the test runs from any directory.
    firestore: {
      rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'),
    },
  });
  // Seeded once with rules disabled so denied update/delete/read cases hit an existing doc
  // regardless of test order.
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(db(ctx), SEEDED), { ok: true });
  });
});

afterAll(async () => {
  await env.cleanup();
});

const paths = [
  SEEDED, // own tenant, existing doc
  'tenants/acme/suggestions/missing', // own tenant, absent doc
  'tenants/globex/suggestions/s1', // another tenant
  'tenants/acme', // tenant root doc
  'users/u1', // arbitrary root doc
];

describe('firestore.rules: browser access is denied', () => {
  it('the emulator is reachable and seeded (admin bypass reads the doc), so the denials below are not vacuous', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const snap = await assertSucceeds(getDoc(doc(db(ctx), SEEDED)));
      expect(snap.exists()).toBe(true);
    });
  });

  const clients = {
    unauthenticated: () => env.unauthenticatedContext(),
    'authenticated with tenantId=acme claim': () =>
      env.authenticatedContext('user-1', { tenantId: 'acme' }),
  };

  for (const [label, makeContext] of Object.entries(clients)) {
    for (const path of paths) {
      it(`${label}: read ${path}`, async () => {
        await assertFails(getDoc(doc(db(makeContext()), path)));
      });
      it(`${label}: write ${path}`, async () => {
        await assertFails(setDoc(doc(db(makeContext()), path), { x: 1 }));
      });
      it(`${label}: delete ${path}`, async () => {
        await assertFails(deleteDoc(doc(db(makeContext()), path)));
      });
    }

    it(`${label}: list tenants/acme/suggestions`, async () => {
      await assertFails(getDocs(collection(db(makeContext()), 'tenants/acme/suggestions')));
    });
    it(`${label}: collection-group query on suggestions`, async () => {
      await assertFails(getDocs(collectionGroup(db(makeContext()), 'suggestions')));
    });
  }
});

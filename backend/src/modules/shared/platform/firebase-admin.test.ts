import { deleteApp, getApps } from 'firebase-admin/app';
import { afterEach, describe, expect, it } from 'vitest';
import { closeFirebaseClients, getAuthClient } from './firebase-admin.js';

// Constructing the clients does not connect anywhere, so this stays a unit test.
describe('Firebase Admin app', () => {
  afterEach(async () => {
    await Promise.all(getApps().map((app) => deleteApp(app)));
  });

  it('reuses one app (and client) per process for the same project', () => {
    const first = getAuthClient({ FIREBASE_PROJECT_ID: 'demo-smash' });
    const second = getAuthClient({ FIREBASE_PROJECT_ID: 'demo-smash' });

    expect(second).toBe(first);
    expect(getApps()).toHaveLength(1);
  });

  it('refuses to hand out the app for a different project', () => {
    getAuthClient({ FIREBASE_PROJECT_ID: 'demo-smash' });

    expect(() => getAuthClient({ FIREBASE_PROJECT_ID: 'demo-other' })).toThrow(/different project/);
  });

  it('closes the app it created and is a no-op when there is none', async () => {
    await closeFirebaseClients();
    getAuthClient({ FIREBASE_PROJECT_ID: 'demo-smash' });

    await closeFirebaseClients();

    expect(getApps()).toHaveLength(0);
  });
});

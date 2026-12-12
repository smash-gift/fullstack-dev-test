import type { Auth } from 'firebase-admin/auth';
import type { TenantSeed } from './seed-data.js';

const isUserNotFound = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  (error as { code?: unknown }).code === 'auth/user-not-found';

// Runs BEFORE any write: an email already registered under another uid (e.g. created by hand in
// the emulator UI) would make createUser fail halfway, after the tenant data was already written.
// Failing up front leaves the project untouched.
export const preflightDemoUsers = async (
  auth: Auth,
  tenants: readonly TenantSeed[],
): Promise<void> => {
  for (const { demoUser } of tenants) {
    try {
      const existing = await auth.getUserByEmail(demoUser.email);
      if (existing.uid !== demoUser.uid) {
        throw new Error(
          `Seed aborted: ${demoUser.email} already belongs to another user (expected uid ${demoUser.uid}). ` +
            'Delete that user or change the seed email.',
        );
      }
    } catch (error) {
      if (!isUserNotFound(error)) throw error;
    }
  }
};

// Get-or-create by fixed uid, then converge: password, verified flag and the tenantId claim are
// always rewritten, so a second run (or a run after manual tampering) ends in the same state.
// The password is passed straight to the Auth API and never logged.
export const upsertDemoUser = async (
  auth: Auth,
  tenant: TenantSeed,
  password: string,
): Promise<void> => {
  const { uid, email } = tenant.demoUser;
  const desired = {
    email,
    password,
    emailVerified: true,
    disabled: false,
    displayName: `${tenant.name} demo`,
  };
  try {
    await auth.getUser(uid);
    await auth.updateUser(uid, desired);
  } catch (error) {
    if (!isUserNotFound(error)) throw error;
    await auth.createUser({ uid, ...desired });
  }
  // Custom claims are replaced as a whole, which keeps the claim set deterministic.
  await auth.setCustomUserClaims(uid, { tenantId: tenant.id });
};

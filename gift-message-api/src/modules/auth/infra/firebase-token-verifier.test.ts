import type { DecodedIdToken } from 'firebase-admin/auth';
import { expect, test } from 'vitest';
import { UnauthenticatedError } from '../domain/unauthenticated.error.js';
import { FirebaseTokenVerifier } from './firebase-token-verifier.js';

test('returns the uid of a valid token', async () => {
  const verifier = new FirebaseTokenVerifier({
    verifyIdToken: () => Promise.resolve({ uid: 'uid-1' } as DecodedIdToken),
  });

  await expect(verifier.verify('token')).resolves.toBe('uid-1');
});

test('turns any verification failure into UnauthenticatedError', async () => {
  const verifier = new FirebaseTokenVerifier({
    verifyIdToken: () => Promise.reject(new Error('auth/id-token-expired')),
  });

  await expect(verifier.verify('token')).rejects.toBeInstanceOf(
    UnauthenticatedError,
  );
});

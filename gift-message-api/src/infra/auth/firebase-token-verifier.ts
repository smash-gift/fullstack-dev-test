import type { Auth } from 'firebase-admin/auth';
import type { TokenVerifier } from '../../application/ports.js';
import { UnauthenticatedError } from '../../domain/errors.js';

export class FirebaseTokenVerifier implements TokenVerifier {
  constructor(private readonly auth: Pick<Auth, 'verifyIdToken'>) {}

  async verify(token: string): Promise<string> {
    try {
      const { uid } = await this.auth.verifyIdToken(token);
      return uid;
    } catch (error) {
      throw new UnauthenticatedError({ cause: error });
    }
  }
}

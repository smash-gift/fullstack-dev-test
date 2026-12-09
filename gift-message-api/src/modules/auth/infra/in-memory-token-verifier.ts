import type { TokenVerifier } from '../application/ports/token-verifier.port.js';
import { UnauthenticatedError } from '../domain/unauthenticated.error.js';

export class InMemoryTokenVerifier implements TokenVerifier {
  // Token to uid.
  constructor(private readonly uids: ReadonlyMap<string, string>) {}

  verify(token: string): Promise<string> {
    const uid = this.uids.get(token);
    return uid
      ? Promise.resolve(uid)
      : Promise.reject(new UnauthenticatedError());
  }
}

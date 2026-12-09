import type { TokenVerifier } from '../../application/ports.js';
import { UnauthenticatedError } from '../../domain/errors.js';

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

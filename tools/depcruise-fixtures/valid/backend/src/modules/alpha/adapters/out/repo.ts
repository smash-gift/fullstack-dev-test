import { client } from '../../../shared/platform/client.js';
import type { RepoPort } from '../../application/ports/repo-port.js';
export class Repo implements RepoPort {
  find(): string {
    return String(client);
  }
}

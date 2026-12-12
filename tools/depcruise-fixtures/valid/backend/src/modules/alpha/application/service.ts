import { beta } from '../../beta/index.js';
import { entity } from '../domain/entity.js';
import type { RepoPort } from './ports/repo-port.js';
export class Service {
  constructor(readonly repo: RepoPort) {}
  readonly parts = [beta, entity];
}

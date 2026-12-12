// Contract tests legitimately pair a port with its adapter, and may use dev dependencies.
import 'vitest';
import { Repo } from '../../adapters/out/repo.js';
export const contract = Repo;

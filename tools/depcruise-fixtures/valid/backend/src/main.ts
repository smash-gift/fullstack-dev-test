// Composition root: allowed to import anything, including adapters and platform.
import { InRoute } from './modules/alpha/adapters/in/route.js';
import { Repo } from './modules/alpha/adapters/out/repo.js';
import { alpha } from './modules/alpha/index.js';
export const app = [InRoute, Repo, alpha];

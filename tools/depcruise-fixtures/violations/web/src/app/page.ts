// feature-public-api-outside: app code reaching into a feature's internals.
import { x } from '../features/b/internal/x.js';
export const y = x;

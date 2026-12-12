// composition-root-only: a file outside modules/ (and not main/app/scripts) deep-importing internals.
import { secret } from './modules/beta/domain/secret.js';
export const x = secret;

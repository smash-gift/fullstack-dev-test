// no-circular: gamma and delta import each other (through the public API, which is allowed).
import { delta } from '../delta/index.js';
export const gamma = delta;

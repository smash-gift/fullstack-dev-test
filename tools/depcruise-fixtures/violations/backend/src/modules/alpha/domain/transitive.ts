// core-never-reaches-adapters: legal import of a public API that (wrongly) re-exports an adapter.
import { leaky } from '../../epsilon/index.js';
export const x = leaky;

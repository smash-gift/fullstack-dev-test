// Public API of the kernel: other modules import from here, never from inner files.
export { err, isErr, isOk, ok } from './result.js';
export type { Err, Ok, Result } from './result.js';
export { validationError } from './validation-error.js';
export type { ValidationError } from './validation-error.js';
export { TenantId } from './tenant-id.js';
export { systemClock } from './clock.js';
export type { Clock } from './clock.js';
export { randomUuidGenerator } from './id-generator.js';
export type { IdGenerator } from './id-generator.js';
export type { TenantContext } from './tenant-context.js';

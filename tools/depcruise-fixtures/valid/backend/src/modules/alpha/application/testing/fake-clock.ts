// Test doubles may use Node APIs that the core itself must not.
import { randomUUID } from 'node:crypto';
export const fakeId = randomUUID;

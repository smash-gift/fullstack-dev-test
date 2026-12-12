// Identifier source behind a port: request ids are asserted in tests and must not depend on
// randomness there; production wires a UUID-based implementation.
export interface IdGenerator {
  next(): string;
}

export const randomUuidGenerator: IdGenerator = { next: () => globalThis.crypto.randomUUID() };

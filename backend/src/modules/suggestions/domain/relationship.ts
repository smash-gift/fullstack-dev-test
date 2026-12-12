import { ok } from '../../shared/kernel/index.js';
import type { Result, ValidationError } from '../../shared/kernel/index.js';
import { parseKindInput } from './kind-input.js';

export const RELATIONSHIP_KINDS = [
  'friend',
  'partner',
  'spouse',
  'parent',
  'child',
  'sibling',
  'grandparent',
  'colleague',
  'manager',
  'client',
  'teacher',
  'other',
] as const;

export type RelationshipKind = (typeof RELATIONSHIP_KINDS)[number];

export class Relationship {
  private constructor(
    readonly kind: RelationshipKind,
    readonly label: string | undefined,
  ) {
    // Frozen so the value object cannot be mutated even through casts or from plain JS.
    Object.freeze(this);
  }

  static create(input: unknown): Result<Relationship, ValidationError> {
    const parsed = parseKindInput(input, RELATIONSHIP_KINDS, 'relationship');
    return parsed.ok ? ok(new Relationship(parsed.value.kind, parsed.value.label)) : parsed;
  }

  equals(other: Relationship): boolean {
    return this.kind === other.kind && this.label === other.label;
  }

  // Text the prompt builder can embed: the label for "other", the kind name otherwise.
  describe(): string {
    return this.label ?? this.kind;
  }
}

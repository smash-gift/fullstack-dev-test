import { describe, expect, it } from 'vitest';
import { kindWithLabelContract } from './kind-with-label.contract.js';
import { Relationship, RELATIONSHIP_KINDS } from './relationship.js';
import { unwrap } from './testing.js';

kindWithLabelContract({
  name: 'Relationship',
  field: 'relationship',
  create: (input) => Relationship.create(input),
  knownKind: 'friend',
  otherKnownKind: 'partner',
});

describe('Relationship (specific)', () => {
  it('lists the approved kinds', () => {
    expect(RELATIONSHIP_KINDS).toEqual([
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
    ]);
  });

  it.each(RELATIONSHIP_KINDS.filter((k) => k !== 'other'))('accepts the known kind %s', (kind) => {
    expect(unwrap(Relationship.create({ kind })).kind).toBe(kind);
  });

  it('describes itself for prompts', () => {
    expect(unwrap(Relationship.create({ kind: 'grandparent' })).describe()).toBe('grandparent');
    expect(
      unwrap(Relationship.create({ kind: 'other', label: 'Former neighbour' })).describe(),
    ).toBe('Former neighbour');
  });
});

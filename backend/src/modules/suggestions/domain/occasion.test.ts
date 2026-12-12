import { describe, expect, it } from 'vitest';
import { kindWithLabelContract } from './kind-with-label.contract.js';
import { Occasion, OCCASION_KINDS } from './occasion.js';
import { unwrap } from './testing.js';

kindWithLabelContract({
  name: 'Occasion',
  field: 'occasion',
  create: (input) => Occasion.create(input),
  knownKind: 'birthday',
  otherKnownKind: 'wedding',
});

describe('Occasion (specific)', () => {
  it('lists the approved kinds', () => {
    expect(OCCASION_KINDS).toEqual([
      'birthday',
      'anniversary',
      'wedding',
      'graduation',
      'new-baby',
      'thank-you',
      'congratulations',
      'get-well',
      'holiday',
      'other',
    ]);
  });

  it.each(OCCASION_KINDS.filter((k) => k !== 'other'))('accepts the known kind %s', (kind) => {
    expect(unwrap(Occasion.create({ kind })).kind).toBe(kind);
  });

  it('describes itself for prompts', () => {
    expect(unwrap(Occasion.create({ kind: 'new-baby' })).describe()).toBe('new-baby');
    expect(unwrap(Occasion.create({ kind: 'other', label: 'Retirement party' })).describe()).toBe(
      'Retirement party',
    );
  });
});

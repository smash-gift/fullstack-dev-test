import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOCALES, OCCASION_KINDS, RELATIONSHIP_KINDS } from '../web/src/features/suggestions/kinds';
import { MAX_LABEL_LENGTH } from '../web/src/features/suggestions/label-validation';

// The web must not import backend code, so this test (outside both workspaces) is the only
// place that reads the backend source. It parses the text, so the backend needs no export for it.
const domain = (file: string) =>
  readFileSync(
    new URL(`../backend/src/modules/suggestions/domain/${file}`, import.meta.url),
    'utf8',
  );

function listFrom(source: string, name: string): string[] {
  const match = new RegExp(`export const ${name} = \\[([^\\]]*)\\]`).exec(source);
  if (match?.[1] === undefined) throw new Error(`${name} not found in backend source`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1] ?? '');
}

describe('web suggestion lists mirror the backend', () => {
  it('occasion kinds', () => {
    expect([...OCCASION_KINDS]).toEqual(listFrom(domain('occasion.ts'), 'OCCASION_KINDS'));
  });
  it('relationship kinds', () => {
    expect([...RELATIONSHIP_KINDS]).toEqual(
      listFrom(domain('relationship.ts'), 'RELATIONSHIP_KINDS'),
    );
  });
  it('locales', () => {
    expect([...LOCALES]).toEqual(listFrom(domain('locale.ts'), 'LOCALES'));
  });
  it('label length limit', () => {
    const match = /MAX_LABEL_LENGTH = (\d+)/.exec(domain('kind-input.ts'));
    expect(MAX_LABEL_LENGTH).toBe(Number(match?.[1]));
  });
});

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Cheap guard against "Trojan source": invisible or direction-changing characters written
// literally in code or tests can make the file read differently from how it executes. Anything
// invisible must be spelled as a \u escape so reviewers can see it.
// Allowed: newline, carriage return, tab and the plain space.
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/gu;
const ALLOWED = new Set(['\n', '\r', '\t', ' ']);

describe('source hygiene', () => {
  it('has no raw invisible or control characters in backend/src/**/*.ts', () => {
    const root = import.meta.dirname;
    const offenders: string[] = [];
    for (const rel of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
      if (!rel.endsWith('.ts')) continue;
      const text = readFileSync(join(root, rel), 'utf8');
      for (const m of text.matchAll(INVISIBLE)) {
        if (ALLOWED.has(m[0])) continue;
        const cp = m[0].codePointAt(0) ?? 0;
        offenders.push(`${rel}: U+${cp.toString(16).toUpperCase().padStart(4, '0')}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

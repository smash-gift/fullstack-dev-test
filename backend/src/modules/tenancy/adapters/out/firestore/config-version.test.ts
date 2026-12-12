import { describe, expect, it } from 'vitest';
import { computeConfigVersion } from './config-version.js';

describe('computeConfigVersion', () => {
  const base = { brandVoice: 'warm', defaultTone: 'warm' };

  it('returns the same value for identical config', () => {
    expect(computeConfigVersion(base)).toBe(computeConfigVersion({ ...base }));
  });

  it('is 16 lowercase hex characters', () => {
    expect(computeConfigVersion(base)).toMatch(/^[0-9a-f]{16}$/);
  });

  it.each([{ brandVoice: 'cold' }, { defaultTone: 'formal' }])('changes when %o changes', (c) => {
    expect(computeConfigVersion({ ...base, ...c })).not.toBe(computeConfigVersion(base));
  });

  it('does not depend on the quota (a quota edit must not flush the cache)', () => {
    const withQuota = { ...base, monthlyQuota: 10 } as typeof base;
    expect(computeConfigVersion(withQuota)).toBe(
      computeConfigVersion({ ...withQuota, monthlyQuota: 99 } as typeof base),
    );
  });
});

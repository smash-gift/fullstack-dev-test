import { describe, expect, it } from 'vitest';
import { MAX_MONTHLY_QUOTA, Tenant } from './index.js';
import { computeConfigVersion } from '../adapters/out/firestore/config-version.js';
import { aTenant, tenantInput, unwrap, unwrapErr } from './testing/index.js';

describe('Tenant', () => {
  it('creates an active tenant from valid input', () => {
    const tenant = aTenant();
    expect(tenant.id.value).toBe('acme');
    expect(tenant.brandVoice.value).toBe('Friendly and warm.');
    expect(tenant.defaultTone.value).toBe('warm');
    expect(tenant.defaultLocale.value).toBe('en');
    expect(tenant.monthlyQuota).toBe(50);
    expect(tenant.isActive()).toBe(true);
  });

  it('reports an inactive tenant as not active', () => {
    expect(aTenant({ status: 'inactive' }).isActive()).toBe(false);
  });

  it.each([
    ['name', { name: '' }],
    ['name', { name: 42 }],
    ['status', { status: 'suspended' }],
    ['status', { status: undefined }],
    ['brandVoice', { brandVoice: '<b>' }],
    ['defaultTone', { defaultTone: '' }],
    ['defaultLocale', { defaultLocale: 'fr' }],
    ['defaultLocale', { defaultLocale: 'PT-br' }],
    ['monthlyQuota', { monthlyQuota: 0 }],
    ['monthlyQuota', { monthlyQuota: -1 }],
    ['monthlyQuota', { monthlyQuota: 1.5 }],
    ['monthlyQuota', { monthlyQuota: Number.NaN }],
    ['monthlyQuota', { monthlyQuota: '5' }],
    ['monthlyQuota', { monthlyQuota: MAX_MONTHLY_QUOTA + 1 }],
    ['name', { name: 'Acme <x>' }],
  ])('rejects invalid %s', (field, override) => {
    expect(unwrapErr(Tenant.create(tenantInput(override), computeConfigVersion))).toMatchObject({
      code: 'validation',
      field,
    });
  });

  it('accepts the quota bounds', () => {
    expect(Tenant.create(tenantInput({ monthlyQuota: 1 }), computeConfigVersion).ok).toBe(true);
    expect(
      unwrap(Tenant.create(tenantInput({ monthlyQuota: MAX_MONTHLY_QUOTA }), computeConfigVersion))
        .monthlyQuota,
    ).toBe(MAX_MONTHLY_QUOTA);
  });

  it('derives configVersion from the normalised brand voice and tone', () => {
    const padded = aTenant({ brandVoice: '  Warm   voice ', defaultTone: ' warm ' });
    expect(padded.configVersion).toBe(
      computeConfigVersion({ brandVoice: 'Warm voice', defaultTone: 'warm' }),
    );
  });

  it('rejects a version rule that returns something malformed', () => {
    expect(unwrapErr(Tenant.create(tenantInput(), () => 'short'))).toMatchObject({
      field: 'configVersion',
    });
  });

  it('is immutable', () => {
    expect(Object.isFrozen(aTenant())).toBe(true);
  });
});

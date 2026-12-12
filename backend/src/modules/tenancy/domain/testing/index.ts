// Test-only helpers (not exported by the module).
import { TenantId } from '../../../shared/kernel/index.js';
import type { Result } from '../../../shared/kernel/index.js';
import { computeConfigVersion } from '../../adapters/out/firestore/config-version.js';
import { Tenant } from '../tenant.js';
import type { TenantInput } from '../tenant.js';

export const unwrap = <T, E>(r: Result<T, E>): T => {
  if (!r.ok) throw new Error(`expected ok, got ${JSON.stringify(r.error)}`);
  return r.value;
};

export const unwrapErr = <T, E>(r: Result<T, E>): E => {
  if (r.ok) throw new Error('expected err, got ok');
  return r.error;
};

export const tenantInput = (overrides: Partial<TenantInput> = {}): TenantInput => ({
  id: unwrap(TenantId.create('acme')),
  name: 'Acme Gifts',
  status: 'active',
  brandVoice: 'Friendly and warm.',
  defaultTone: 'warm',
  defaultLocale: 'en',
  monthlyQuota: 50,
  ...overrides,
});

export const aTenant = (overrides: Partial<TenantInput> = {}): Tenant =>
  unwrap(Tenant.create(tenantInput(overrides), computeConfigVersion));

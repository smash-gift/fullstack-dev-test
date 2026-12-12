import { err, validationError } from '../../../../shared/kernel/index.js';
import type { Result, TenantId, ValidationError } from '../../../../shared/kernel/index.js';
import type { TenantRecordInvalid } from '../../../application/ports/tenant-repository.js';
import { Tenant } from '../../../domain/index.js';
import { computeConfigVersion } from './config-version.js';

// Shape of `tenants/{tenantId}`. The id is the document path, not a field.
export interface TenantDocument {
  readonly name: string;
  readonly status: string;
  readonly brandVoice: string;
  readonly defaultTone: string;
  readonly defaultLocale: string;
  readonly monthlyQuota: number;
  readonly configVersion: string;
}

export const toDocument = (tenant: Tenant): TenantDocument => ({
  name: tenant.name,
  status: tenant.status,
  brandVoice: tenant.brandVoice.value,
  defaultTone: tenant.defaultTone.value,
  defaultLocale: tenant.defaultLocale.value,
  monthlyQuota: tenant.monthlyQuota,
  // Derived again from the tenant's own values rather than copied, so what is stored can never
  // disagree with the fields next to it.
  configVersion: computeConfigVersion({
    brandVoice: tenant.brandVoice.value,
    defaultTone: tenant.defaultTone.value,
  }),
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// Stored data is untrusted (a hand edit, an old schema, a bad migration): it goes back through the
// domain factory, so a document can never produce a Tenant that breaks the invariants. The stored
// configVersion is informational and IGNORED: the version is recomputed from the validated fields,
// so a hand-edited brandVoice with a stale version can never keep serving an old cache.
export const fromDocument = (
  tenantId: TenantId,
  data: unknown,
): Result<Tenant, ValidationError> => {
  if (!isRecord(data)) {
    return err(validationError('document', 'must be an object'));
  }
  return Tenant.create(
    {
      id: tenantId,
      name: data.name,
      status: data.status,
      brandVoice: data.brandVoice,
      defaultTone: data.defaultTone,
      defaultLocale: data.defaultLocale,
      monthlyQuota: data.monthlyQuota,
    },
    computeConfigVersion,
  );
};

// Names the failing field and rule only, never the stored value, so it is safe to log.
export const toRecordInvalid = (
  tenantId: TenantId,
  error: ValidationError,
): TenantRecordInvalid => ({
  code: 'tenant-record-invalid',
  tenantId: tenantId.value,
  reason: `${error.field}: ${error.message}`,
});

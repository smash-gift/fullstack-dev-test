import { err, ok, validationError } from '../../shared/kernel/index.js';
import type { Result, TenantId, ValidationError } from '../../shared/kernel/index.js';
import { BrandVoice } from './brand-voice.js';
import { parseSafeText } from './safe-text.js';
import { TenantLocale } from './tenant-locale.js';
import { Tone } from './tone.js';

export const TENANT_STATUSES = ['active', 'inactive'] as const;
export type TenantStatus = (typeof TENANT_STATUSES)[number];

export const MAX_TENANT_NAME_LENGTH = 80;
// Bounds a typo (an extra zero) from becoming an effectively unlimited, unbilled quota.
export const MAX_MONTHLY_QUOTA = 1_000_000;
const CONFIG_VERSION = /^[0-9a-f]{16}$/;

// Raw, unvalidated fields: the same shape whether they come from provisioning code or from a
// stored document (which is untrusted data). There is deliberately NO configVersion here: it is
// derived from the validated fields, so no caller or stored document can assert one.
export interface TenantInput {
  readonly id: TenantId;
  readonly name: unknown;
  readonly status: unknown;
  readonly brandVoice: unknown;
  readonly defaultTone: unknown;
  readonly defaultLocale: unknown;
  readonly monthlyQuota: unknown;
}

// The version rule (a content hash, see the Firestore adapter) is injected so the domain stays
// free of crypto and storage concerns while still owning WHEN a version exists: always, derived
// from the normalised brand voice and tone.
export type ConfigVersionOf = (config: {
  readonly brandVoice: string;
  readonly defaultTone: string;
}) => string;

// Aggregate root.
export class Tenant {
  private constructor(
    readonly id: TenantId,
    readonly name: string,
    readonly status: TenantStatus,
    readonly brandVoice: BrandVoice,
    readonly defaultTone: Tone,
    readonly defaultLocale: TenantLocale,
    readonly monthlyQuota: number,
    readonly configVersion: string,
  ) {
    Object.freeze(this);
  }

  static create(
    input: TenantInput,
    configVersionOf: ConfigVersionOf,
  ): Result<Tenant, ValidationError> {
    const name = parseSafeText('name', input.name, MAX_TENANT_NAME_LENGTH);
    if (!name.ok) return name;
    const status = TENANT_STATUSES.find((s) => s === input.status);
    if (status === undefined) {
      return err(validationError('status', `must be one of: ${TENANT_STATUSES.join(', ')}`));
    }
    const brandVoice = BrandVoice.create(input.brandVoice);
    if (!brandVoice.ok) return brandVoice;
    const tone = Tone.create(input.defaultTone);
    if (!tone.ok) return tone;
    const locale = TenantLocale.create(input.defaultLocale);
    if (!locale.ok) return locale;
    const quota = input.monthlyQuota;
    if (
      typeof quota !== 'number' ||
      !Number.isInteger(quota) ||
      quota < 1 ||
      quota > MAX_MONTHLY_QUOTA
    ) {
      return err(
        validationError(
          'monthlyQuota',
          `must be an integer from 1 to ${String(MAX_MONTHLY_QUOTA)}`,
        ),
      );
    }
    const version = configVersionOf({
      brandVoice: brandVoice.value.value,
      defaultTone: tone.value.value,
    });
    if (!CONFIG_VERSION.test(version)) {
      return err(validationError('configVersion', 'must be 16 lowercase hex characters'));
    }
    return ok(
      new Tenant(
        input.id,
        name.value,
        status,
        brandVoice.value,
        tone.value,
        locale.value,
        quota,
        version,
      ),
    );
  }

  isActive(): boolean {
    return this.status === 'active';
  }
}

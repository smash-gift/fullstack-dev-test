import { createHash } from 'node:crypto';

// Only the fields that change what the model GENERATES. Deliberately excluded:
// - monthlyQuota: editing the quota must not flush a still-valid suggestion cache.
// - defaultLocale: the locale comes from each request and is already its own cache-key part.
// - fallback templates: fallbacks are never cached.
export interface VersionedTenantConfig {
  readonly brandVoice: string;
  readonly defaultTone: string;
}

// Content hash instead of a counter: the seed is idempotent, so re-seeding identical config must
// yield the SAME version (cache stays warm) while any real change yields a new one. A fixed key
// order keeps the JSON, and thus the hash, stable.
export const computeConfigVersion = (config: VersionedTenantConfig): string =>
  createHash('sha256')
    .update(JSON.stringify([config.brandVoice, config.defaultTone]))
    .digest('hex')
    .slice(0, 16);

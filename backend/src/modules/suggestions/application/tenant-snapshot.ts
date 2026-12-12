import type { TenantId } from '../../shared/kernel/index.js';

// What `suggestions` needs to know about a tenant. Owned here (not imported from `tenancy`) so the
// modules stay decoupled; the composition root maps the tenancy model into this shape.
export interface TenantSnapshot {
  readonly id: TenantId;
  // Bumped when the tenant's brand config changes; part of the cache key so edits take effect
  // immediately instead of after the TTL.
  readonly configVersion: string;
  readonly brandVoice: string;
  readonly tone: string;
  // Real LLM calls the tenant may make per month (cache hits and fallbacks do not count).
  readonly monthlyQuota: number;
}

import type { TenantId } from './tenant-id.js';

// The request-scoped identity use cases and repositories read. The auth plugin (task 3.3)
// verifies the session and builds it; nothing derives the tenant from body, query or headers, so
// a client cannot ask for another tenant's data. The shape is structural (not imported from a
// feature module) so the kernel and the auth plugin do not depend on `suggestions`; a
// TenantSnapshot is assignable to `tenant`. Lives in the kernel (not platform) because
// repositories in the core ports speak in terms of it.
export interface TenantContext {
  readonly tenant: {
    readonly id: TenantId;
    readonly configVersion: string;
    readonly brandVoice: string;
    readonly tone: string;
    readonly monthlyQuota: number;
  };
  readonly userId: string;
}

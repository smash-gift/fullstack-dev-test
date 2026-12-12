import type { Result, TenantId } from '../../../shared/kernel/index.js';
import type { Tenant } from '../../domain/index.js';

// A stored tenant that fails domain validation. Distinct from "not found" so callers (and
// operators reading logs) can tell a missing tenant from a corrupt record. `reason` names the
// failing field and rule only, never stored values.
export interface TenantRecordInvalid {
  readonly code: 'tenant-record-invalid';
  readonly tenantId: string;
  readonly reason: string;
}

export interface TenantRepository {
  // Ok(undefined) = no such tenant. Infrastructure faults reject; they are not expected outcomes.
  findById(tenantId: TenantId): Promise<Result<Tenant | undefined, TenantRecordInvalid>>;
  // Create-or-replace the whole record (provisioning and seeding are idempotent).
  save(tenant: Tenant): Promise<void>;
}

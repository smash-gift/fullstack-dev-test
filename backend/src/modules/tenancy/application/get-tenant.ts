import { err, ok } from '../../shared/kernel/index.js';
import type { Result, TenantId } from '../../shared/kernel/index.js';
import type { Tenant } from '../domain/index.js';
import type { TenantRecordInvalid, TenantRepository } from './ports/tenant-repository.js';

export interface TenantNotFound {
  readonly code: 'tenant-not-found';
}

// Runs during auth bootstrap, before a TenantContext exists. It only loads: deciding what a
// missing, corrupt or inactive tenant means for the request (403) belongs to the auth plugin.
export class GetTenant {
  constructor(private readonly tenants: TenantRepository) {}

  async execute(tenantId: TenantId): Promise<Result<Tenant, TenantNotFound | TenantRecordInvalid>> {
    const found = await this.tenants.findById(tenantId);
    if (!found.ok) return found;
    return found.value === undefined ? err({ code: 'tenant-not-found' }) : ok(found.value);
  }
}

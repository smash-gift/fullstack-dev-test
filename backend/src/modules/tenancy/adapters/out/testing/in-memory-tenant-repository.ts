import { err, ok } from '../../../../shared/kernel/index.js';
import type { Result, TenantId } from '../../../../shared/kernel/index.js';
import type {
  TenantRecordInvalid,
  TenantRepository,
} from '../../../application/ports/tenant-repository.js';
import type { Tenant } from '../../../domain/index.js';
import { fromDocument, toDocument, toRecordInvalid } from '../firestore/tenant-document.js';

// Test double that stores the DOCUMENT form, like the real adapter, so it shares the mapper and
// can hold a corrupt record. Keyed by tenant id: another tenant's id misses, as in Firestore.
export class InMemoryTenantRepository implements TenantRepository {
  private readonly docs = new Map<string, unknown>();

  putRaw(tenantId: string, data: unknown): void {
    this.docs.set(tenantId, data);
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async port
  async findById(tenantId: TenantId): Promise<Result<Tenant | undefined, TenantRecordInvalid>> {
    if (!this.docs.has(tenantId.value)) return ok(undefined);
    const tenant = fromDocument(tenantId, this.docs.get(tenantId.value));
    return tenant.ok ? ok(tenant.value) : err(toRecordInvalid(tenantId, tenant.error));
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async port
  async save(tenant: Tenant): Promise<void> {
    this.docs.set(tenant.id.value, toDocument(tenant));
  }
}

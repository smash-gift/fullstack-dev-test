import type { Firestore } from 'firebase-admin/firestore';
import { err, ok } from '../../../../shared/kernel/index.js';
import type { Result, TenantId } from '../../../../shared/kernel/index.js';
import { TenantScopedRepository } from '../../../../shared/platform/firestore/tenant-scoped-repository.js';
import type {
  TenantRecordInvalid,
  TenantRepository,
} from '../../../application/ports/tenant-repository.js';
import type { Tenant } from '../../../domain/index.js';
import { fromDocument, toDocument, toRecordInvalid } from './tenant-document.js';

export class FirestoreTenantRepository extends TenantScopedRepository implements TenantRepository {
  // The base constructor is protected; a public one is needed to instantiate it.
  constructor(deps: { readonly db: Firestore }) {
    super(deps.db);
  }

  async findById(tenantId: TenantId): Promise<Result<Tenant | undefined, TenantRecordInvalid>> {
    // The lookup happens before any TenantContext exists (it is what builds one), so it uses the
    // trusted-id accessor. The id comes from the verified token claim, already validated as a
    // TenantId, never from a client-controlled field.
    const snapshot = await this.tenantDocForTrustedTenantId(tenantId).get();
    if (!snapshot.exists) return ok(undefined);
    const tenant = fromDocument(tenantId, snapshot.data());
    if (!tenant.ok) {
      return err(toRecordInvalid(tenantId, tenant.error));
    }
    return ok(tenant.value);
  }

  async save(tenant: Tenant): Promise<void> {
    // `set` without merge overwrites the whole document, so a field dropped from the model does
    // not linger from an older write. Trusted accessor: provisioning/seeding run outside a request.
    await this.tenantDocForTrustedTenantId(tenant.id).set(toDocument(tenant));
  }
}

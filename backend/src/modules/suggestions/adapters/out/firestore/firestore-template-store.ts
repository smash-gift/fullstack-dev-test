import type { Firestore } from 'firebase-admin/firestore';
import type { TenantId } from '../../../../shared/kernel/index.js';
import { TenantScopedRepository } from '../../../../shared/platform/firestore/tenant-scoped-repository.js';
import type { TemplateStore } from './template-store.js';

export const TEMPLATES_COLLECTION = 'fallbackTemplates';

// Reads `tenants/{tenantId}/fallbackTemplates/{id}` by id (no query, so no index and one read).
export class FirestoreTemplateStore extends TenantScopedRepository implements TemplateStore {
  constructor(deps: { readonly db: Firestore }) {
    super(deps.db);
  }

  async find(tenantId: TenantId, templateId: string): Promise<unknown> {
    // The request carries a TenantId, not a TenantContext. That id comes from the verified
    // TenantContext upstream (the use case input), never from the client, so the trusted accessor
    // is appropriate here.
    const snapshot = await this.docRefForTrustedTenantId(
      tenantId,
      TEMPLATES_COLLECTION,
      templateId,
    ).get();
    return snapshot.exists ? snapshot.data() : undefined;
  }
}

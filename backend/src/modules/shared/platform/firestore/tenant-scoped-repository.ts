import type { CollectionReference, DocumentReference, Firestore } from 'firebase-admin/firestore';
import type { TenantContext, TenantId } from '../../kernel/index.js';
import { tenantCollectionPath, tenantDocPath, tenantDocumentPath } from './tenant-paths.js';

/**
 * Base class of every Firestore repository that stores tenant data.
 *
 * The Admin SDK bypasses Security Rules, so isolation has to live in code: this is the ONLY file
 * allowed to touch the raw Firestore API. The `tenant-isolation/no-raw-firestore` ESLint rule
 * forbids `collection`/`doc`/`collectionGroup`/`getAll`/`runTransaction` and every way back out
 * of a returned reference (`parent`, `firestore`, `listCollections`, `batch`, ...) elsewhere in
 * backend/src, and it cannot be disabled by comment. Subclasses can only reach
 * `tenants/{tenantId}/...`.
 *
 * The normal accessors take a TenantContext: the identity the auth plugin verified. The
 * `...ForTrustedTenantId` variants take a bare TenantId and exist ONLY for flows that run before
 * or without a request context (seeding, auth bootstrap): the caller vouches that the id is not
 * client-controlled.
 *
 * Transactions, batches and batched reads are deliberately not exposed yet. When a use case needs
 * one, add a tenant-scoped helper HERE (never by disabling the lint rule), so every path keeps
 * flowing through the validated builders.
 */
export abstract class TenantScopedRepository {
  protected constructor(private readonly db: Firestore) {}

  /** `tenants/{tenantId}/{name}`. */
  protected collection(context: TenantContext, name: string): CollectionReference {
    return this.collectionForTrustedTenantId(context.tenant.id, name);
  }

  /**
   * `tenants/{tenantId}/{collectionName}/{id}`. The id is validated as one safe segment, which
   * is why callers must use this instead of `collection(...).doc(id)` (a raw `doc` is forbidden).
   */
  protected docRef(context: TenantContext, collectionName: string, id: string): DocumentReference {
    return this.docRefForTrustedTenantId(context.tenant.id, collectionName, id);
  }

  /** The tenant's own document, `tenants/{tenantId}` (tenant configuration). */
  protected tenantDoc(context: TenantContext): DocumentReference {
    return this.tenantDocForTrustedTenantId(context.tenant.id);
  }

  /** Pre-auth flows only (seed, auth bootstrap). Prefer {@link collection}. */
  protected collectionForTrustedTenantId(tenantId: TenantId, name: string): CollectionReference {
    return this.db.collection(tenantCollectionPath(tenantId, name));
  }

  /** Pre-auth flows only (seed, auth bootstrap). Prefer {@link docRef}. */
  protected docRefForTrustedTenantId(
    tenantId: TenantId,
    collectionName: string,
    id: string,
  ): DocumentReference {
    return this.db.doc(tenantDocumentPath(tenantId, collectionName, id));
  }

  /** Pre-auth flows only (tenant lookup during auth bootstrap). Prefer {@link tenantDoc}. */
  protected tenantDocForTrustedTenantId(tenantId: TenantId): DocumentReference {
    return this.db.doc(tenantDocPath(tenantId));
  }
}

// Explicit public entry of the Firestore tenant adapter: what composition roots and the seed need.
export { computeConfigVersion } from './config-version.js';
export type { VersionedTenantConfig } from './config-version.js';
export { FirestoreTenantRepository } from './firestore-tenant-repository.js';
export { fromDocument, toDocument } from './tenant-document.js';
export type { TenantDocument } from './tenant-document.js';

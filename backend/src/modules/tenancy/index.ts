// Public API of the `tenancy` module: only domain and application are exported.
export * from './domain/index.js';
export { GetTenant } from './application/get-tenant.js';
export type { TenantNotFound } from './application/get-tenant.js';
export type {
  TenantRecordInvalid,
  TenantRepository,
} from './application/ports/tenant-repository.js';

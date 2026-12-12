import type { TenantId } from '../../../shared/kernel/index.js';

// Opaque to the use case: it only hands the ticket back to `release`. The Redis adapter encodes
// the quota window it consumed from, so a release lands in THAT window even if the month rolled
// over while the model call was running.
export type QuotaTicket = string;

export type QuotaDecision =
  | { readonly allowed: true; readonly ticket: QuotaTicket }
  | { readonly allowed: false; readonly retryAfterSeconds: number };

// Atomic check-and-consume: a separate "check" then "consume" would let concurrent replicas
// overshoot the tenant limit. Implementations may reject; the use case then fails open.
//
// Fail-fast contract: fail-open only works if a failure is reported quickly. A call that hangs
// is not a failure, it is an outage of the whole endpoint. Implementations must settle within a
// short bound (e.g. ioredis `commandTimeout` and `enableOfflineQueue: false`).
export interface UsageQuota {
  // `limit` is the tenant's monthly allowance, read from the tenant config by the caller.
  tryConsume(tenantId: TenantId, limit: number): Promise<QuotaDecision>;
  // Best-effort compensation of ONE successful tryConsume (pass the ticket it returned), used when the model call ended in a
  // fallback: design #12 says only real LLM calls count. It must never go below zero. May reject;
  // the use case then keeps serving (the tenant is over-billed by one unit at worst).
  release(tenantId: TenantId, ticket: QuotaTicket): Promise<void>;
}

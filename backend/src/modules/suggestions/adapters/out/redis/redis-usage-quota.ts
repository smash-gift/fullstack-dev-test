import type { Redis } from 'ioredis';
import type { QuotaDecision, UsageQuota } from '../../../application/ports/usage-quota.js';
import type { Clock, TenantId } from '../../../../shared/kernel/index.js';
import { monthKey, nextMonthStart, secondsUntilNextMonth } from './quota-window.js';

// Check and increment in ONE script: Redis runs a script without interleaving other commands, so
// concurrent replicas cannot both pass the check and overshoot the limit (GET-then-INCR would).
// Returns 1 when consumed, 0 when the limit was already reached.
// EXPIREAT is idempotent and runs on every consume so a counter can never be left without expiry,
// even if a previous call died between INCR and EXPIRE.
const CONSUME_SCRIPT = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
if current >= tonumber(ARGV[1]) then return 0 end
redis.call('INCR', KEYS[1])
redis.call('EXPIREAT', KEYS[1], ARGV[2])
return 1
`;

// Decrement only while positive: a release must never push the counter below zero (for example
// after the counter expired or Redis lost its data in between).
const RELEASE_SCRIPT = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
if current > 0 then redis.call('DECR', KEYS[1]) end
return 0
`;

// The counter lives a day past the month end: the month is part of its name so a stale one is
// harmless, and the grace covers clock skew between replicas.
const EXPIRY_GRACE_SECONDS = 24 * 60 * 60;

// A ticket is the `YYYY-MM` window the unit was consumed from. Anything else is ignored so a
// forged or corrupted ticket can never address another Redis entry.
const TICKET_PATTERN = /^\d{4}-\d{2}$/;

// Commands added by `defineCommand`. ioredis sends EVALSHA (script body only once) and falls back
// to EVAL on NOSCRIPT, e.g. after a Redis restart flushed the script cache.
interface QuotaCommands {
  quotaConsume(counter: string, limit: string, expireAt: string): Promise<number>;
  quotaRelease(counter: string): Promise<number>;
}

// Durability caveat (design #12): the counter lives only in Redis. If Redis restarts without
// AOF/RDB persistence, tenants get their month's allowance back. Accepted: the quota is a cost
// guard, not billing; production Redis should run with AOF (`appendonly yes`).
//
// Timeout caveat: when `commandTimeout` fires, the script may still run on Redis. The unit is then
// consumed although the caller saw a rejection (fail-open, so it also skips the release): the
// tenant is over-counted by one at worst, which is the safe side for a cost guard.
export class RedisUsageQuota implements UsageQuota {
  private readonly commands: QuotaCommands;

  constructor(
    redis: Redis,
    private readonly clock: Clock,
  ) {
    redis.defineCommand('quotaConsume', { numberOfKeys: 1, lua: CONSUME_SCRIPT });
    redis.defineCommand('quotaRelease', { numberOfKeys: 1, lua: RELEASE_SCRIPT });
    this.commands = redis as unknown as QuotaCommands;
  }

  async tryConsume(tenantId: TenantId, limit: number): Promise<QuotaDecision> {
    const now = this.clock.now();
    const window = monthKey(now);
    const expireAt = Math.floor(nextMonthStart(now).getTime() / 1000) + EXPIRY_GRACE_SECONDS;
    const consumed = await this.commands.quotaConsume(
      counterName(tenantId, window),
      String(limit),
      String(expireAt),
    );
    return consumed === 1
      ? { allowed: true, ticket: window }
      : { allowed: false, retryAfterSeconds: secondsUntilNextMonth(now) };
  }

  // Releases into the window named by the ticket, NOT the current month: a unit consumed at
  // 23:59:58 and released after midnight must go back to the old month.
  async release(tenantId: TenantId, ticket: string): Promise<void> {
    if (!TICKET_PATTERN.test(ticket)) return;
    await this.commands.quotaRelease(counterName(tenantId, ticket));
  }
}

function counterName(tenantId: TenantId, window: string): string {
  return `quota:${tenantId.value}:${window}`;
}

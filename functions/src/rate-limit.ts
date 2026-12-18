export const IP_LIMIT = 20;
export const IP_WINDOW_MS = 5 * 60 * 1000;
const MAX_IP_BUCKETS = 1000;

export class RateLimitError extends Error {
  constructor() {
    super("Too many requests.");
    this.name = "RateLimitError";
  }
}

type IpRequest = {
  ip?: string;
  header?: (name: string) => string | string[] | undefined;
};

const buckets = new Map<string, number[]>();

export function clientIp(request: IpRequest): string {
  const direct = request.ip?.trim() ?? "";
  if (direct.length > 0) return direct;
  const forwarded = request.header?.("x-forwarded-for");
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const first = raw?.split(",")[0]?.trim() ?? "";
  return first.length > 0 ? first : "unknown";
}

export function assertWithinIpLimit(ip: string, now = Date.now()): void {
  const key = ip.trim() || "unknown";
  const hits = (buckets.get(key) ?? []).filter((at) => now - at < IP_WINDOW_MS);
  if (hits.length >= IP_LIMIT) {
    remember(key, hits);
    throw new RateLimitError();
  }
  hits.push(now);
  remember(key, hits);
}

export function clearIpLimit(): void {
  buckets.clear();
}

function remember(key: string, hits: number[]): void {
  buckets.delete(key);
  buckets.set(key, hits);
  while (buckets.size > MAX_IP_BUCKETS) {
    const oldest = buckets.keys().next().value;
    if (oldest === undefined) return;
    buckets.delete(oldest);
  }
}

export type DependencyState = 'up' | 'down' | 'unknown';
export type DependencyName = 'redis' | 'firestore';
export type DependencyStatus = Readonly<Record<DependencyName, DependencyState>>;
/** A probe resolves when the dependency answers and rejects (or hangs) otherwise. */
export type DependencyProbe = () => Promise<unknown>;
export type DependencyProbes = Partial<Record<DependencyName, DependencyProbe>>;

export interface DependencyStatusOptions {
  readonly probes: DependencyProbes;
  /** Per-probe deadline: a hung dependency is reported "down" instead of stalling the answer. */
  readonly timeoutMs?: number;
  /** How long a result is reused. Traefik checks every ~2 s per replica; deps are not hammered. */
  readonly ttlMs?: number;
}

const NAMES: readonly DependencyName[] = ['redis', 'firestore'];

// Informational only: the readiness verdict never depends on this (design #4). Redis and Firestore
// outages degrade features (fail-open cache/quota, fallback) but a replica can still serve, and
// pulling every replica out because Redis is down would turn a degradation into a full outage.
export class DependencyStatusReporter {
  private readonly probes: DependencyProbes;
  private readonly timeoutMs: number;
  private readonly ttlMs: number;
  private cached: { readonly at: number; readonly value: DependencyStatus } | undefined;
  // Single-flight: concurrent health checks share one probe run instead of N x replicas pings.
  private inFlight: Promise<DependencyStatus> | undefined;

  constructor({ probes, timeoutMs = 200, ttlMs = 3000 }: DependencyStatusOptions) {
    this.probes = probes;
    this.timeoutMs = timeoutMs;
    this.ttlMs = ttlMs;
  }

  snapshot(): Promise<DependencyStatus> {
    if (this.cached && Date.now() - this.cached.at < this.ttlMs) {
      return Promise.resolve(this.cached.value);
    }
    this.inFlight ??= this.refresh().finally(() => {
      this.inFlight = undefined;
    });
    return this.inFlight;
  }

  private async refresh(): Promise<DependencyStatus> {
    const entries = await Promise.all(
      NAMES.map(async (name) => [name, await this.run(this.probes[name])] as const),
    );
    const value = Object.fromEntries(entries) as DependencyStatus;
    this.cached = { at: Date.now(), value };
    return value;
  }

  private async run(probe: DependencyProbe | undefined): Promise<DependencyState> {
    if (!probe) return 'unknown';
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<'down'>((resolve) => {
      timer = setTimeout(() => {
        resolve('down');
      }, this.timeoutMs);
    });
    try {
      return await Promise.race([
        Promise.resolve()
          .then(probe)
          .then(
            () => 'up' as const,
            () => 'down' as const,
          ),
        deadline,
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
}

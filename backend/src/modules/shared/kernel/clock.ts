// Time comes through a port so use cases stay deterministic in tests (latency, createdAt).
export interface Clock {
  now(): Date;
}

// Wall clock on purpose: latencyMs is a few ms off if the clock steps (NTP); accepted for now.
export const systemClock: Clock = { now: () => new Date() };

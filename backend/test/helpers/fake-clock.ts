import type { Clock } from "../../src/application/ports/clock.js";

/** Moves only when told to. It is independent from Vitest fake timers: advance both. */
export class FakeClock implements Clock {
  constructor(private time = 0) {}

  now(): number {
    return this.time;
  }

  advance(ms: number): void {
    this.time += ms;
  }
}

import type { Clock } from '../../../../../shared/kernel/index.js';
import { GiftMessage, SuggestionSet } from '../../../../domain/index.js';
import { unwrap } from '../../../../domain/testing.js';

// Adapters may not import use cases (adapters-out-only-ports), so the Redis tests carry their own
// tiny helpers instead of reusing the application fakes.
export const makeSet = (...texts: string[]): SuggestionSet =>
  unwrap(SuggestionSet.create(texts.map((t) => unwrap(GiftMessage.create(t)))));

export class MutableClock implements Clock {
  constructor(private current: Date) {}
  now(): Date {
    return this.current;
  }
  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}

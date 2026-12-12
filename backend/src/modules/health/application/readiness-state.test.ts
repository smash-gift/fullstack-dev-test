import { describe, expect, it } from 'vitest';
import { ReadinessState } from './readiness-state.js';

describe('ReadinessState', () => {
  it('starts ready and flips to shutting down, idempotently', () => {
    const state = new ReadinessState();
    expect(state.isShuttingDown).toBe(false);

    state.beginShutdown();
    state.beginShutdown();

    expect(state.isShuttingDown).toBe(true);
  });
});

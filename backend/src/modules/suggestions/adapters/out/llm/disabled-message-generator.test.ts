import { describe, expect, it } from 'vitest';
import type { MessageGenerator } from '../../../application/ports/message-generator.js';
import { unwrapErr } from '../../../domain/testing.js';
import { contractRequest } from './message-generator.contract.js';
import { DisabledMessageGenerator } from './disabled-message-generator.js';
import { PROMPT_VERSION } from './prompt-builder.js';

describe('DisabledMessageGenerator', () => {
  it('fails every call with "disabled" and no usage (nothing was billed)', async () => {
    // Called through the port, the way the use case calls it.
    const generator: MessageGenerator = new DisabledMessageGenerator();
    const failure = unwrapErr(await generator.generate(contractRequest()));
    expect(failure).toEqual({ reason: 'disabled' });
  });

  it('reports the current prompt version so cache keys stay consistent across providers', () => {
    expect(new DisabledMessageGenerator().promptVersion).toBe(PROMPT_VERSION);
  });
});

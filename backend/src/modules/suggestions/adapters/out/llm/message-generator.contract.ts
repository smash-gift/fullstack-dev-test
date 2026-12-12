import { describe, expect, it } from 'vitest';
import { TenantId } from '../../../../shared/kernel/index.js';
import { GENERATION_FAILURE_REASONS } from '../../../application/ports/message-generator.js';
import type {
  GenerationRequest,
  MessageGenerator,
} from '../../../application/ports/message-generator.js';
import {
  Locale,
  MAX_SUGGESTIONS,
  MIN_SUGGESTIONS,
  Occasion,
  Relationship,
} from '../../../domain/index.js';
import { unwrap } from '../../../domain/testing.js';

// What each implementation (fake, Gemini with a mocked SDK) offers to the shared suite: a way to
// make the next call succeed and a way to make it fail with an expected provider failure.
export interface MessageGeneratorContractHarness {
  readonly generator: MessageGenerator;
  arrangeSuccess(): void;
  arrangeFailure(): void;
}

export const contractRequest = (): GenerationRequest => ({
  tenant: {
    id: unwrap(TenantId.create('acme')),
    configVersion: 'cfg-1',
    brandVoice: 'warm and playful',
    tone: 'friendly',
    monthlyQuota: 1000,
  },
  occasion: unwrap(Occasion.create({ kind: 'birthday' })),
  relationship: unwrap(Relationship.create({ kind: 'other', label: 'a mentor' })),
  locale: unwrap(Locale.create('pt-BR')),
});

const isTokenCount = (n: unknown): boolean => Number.isInteger(n) && (n as number) >= 0;

// The behaviour the use case relies on, whatever the provider: a set within the domain limits plus
// billable usage on success, a reason from the closed list on failure, and never a rejection for
// an expected failure (the use case would count it as 'unexpected').
export function runMessageGeneratorContract(
  name: string,
  setup: () => MessageGeneratorContractHarness,
): void {
  describe(`MessageGenerator contract: ${name}`, () => {
    it('exposes a non-empty prompt version (part of the cache key)', () => {
      const { generator } = setup();
      expect(typeof generator.promptVersion).toBe('string');
      expect(generator.promptVersion.length).toBeGreaterThan(0);
    });

    it('returns 2 to 3 messages and the token usage on success', async () => {
      const harness = setup();
      harness.arrangeSuccess();
      const result = await harness.generator.generate(contractRequest());
      const value = unwrap(result);
      expect(value.messages.size).toBeGreaterThanOrEqual(MIN_SUGGESTIONS);
      expect(value.messages.size).toBeLessThanOrEqual(MAX_SUGGESTIONS);
      expect(isTokenCount(value.usage.inputTokens)).toBe(true);
      expect(isTokenCount(value.usage.outputTokens)).toBe(true);
    });

    it('returns an Err with a reason from the closed list on an expected failure', async () => {
      const harness = setup();
      harness.arrangeFailure();
      const result = await harness.generator.generate(contractRequest());
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(GENERATION_FAILURE_REASONS).toContain(result.error.reason);
        if (result.error.usage !== undefined) {
          expect(isTokenCount(result.error.usage.inputTokens)).toBe(true);
          expect(isTokenCount(result.error.usage.outputTokens)).toBe(true);
        }
      }
    });

    it('answers Err timeout without generating when the signal is already aborted', async () => {
      const harness = setup();
      harness.arrangeSuccess();
      const controller = new AbortController();
      controller.abort();
      const result = await harness.generator.generate(contractRequest(), {
        signal: controller.signal,
      });
      // The port: once aborted, the answer is 'timeout' (the caller's deadline), never a rejection
      // and never a late success the caller has already given up on.
      expect(result).toEqual({ ok: false, error: { reason: 'timeout' } });
    });
  });
}

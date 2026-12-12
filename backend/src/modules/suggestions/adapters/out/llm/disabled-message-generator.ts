import { err } from '../../../../shared/kernel/index.js';
import type { Result } from '../../../../shared/kernel/index.js';
import type {
  GeneratedMessages,
  GenerationFailure,
  MessageGenerator,
} from '../../../application/ports/message-generator.js';
import { PROMPT_VERSION } from './prompt-builder.js';

// Wired by the composition root when no LLM key is configured: the app still boots and every
// request is answered by the fallback, with `disabled` as the metric reason instead of a fake
// provider error. Not transient, so the retry/breaker policy leaves it alone.
export class DisabledMessageGenerator implements MessageGenerator {
  // Same version as a real provider: the cache never stores fallback answers, but keeping one
  // version per prompt avoids a second meaning for the key when the key is added later.
  readonly promptVersion = PROMPT_VERSION;

  generate(): Promise<Result<GeneratedMessages, GenerationFailure>> {
    return Promise.resolve(err({ reason: 'disabled' }));
  }
}

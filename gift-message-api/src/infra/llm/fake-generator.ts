import type {
  GeneratedMessages,
  MessageGenerator,
} from '../../application/ports.js';
import {
  LlmConfigurationError,
  LlmRateLimitedError,
  LlmTimeoutError,
  LlmUnavailableError,
} from '../../domain/errors.js';
import type { GiftRequest } from '../../domain/gift-request.js';

export const FAKE_MODES = [
  'ok',
  'timeout',
  'rate_limited',
  'server_error',
  'invalid_output',
  'unauthorized',
] as const;
export type FakeMode = (typeof FAKE_MODES)[number];

const MODEL = 'fake';

// Six messages, so excluding the three on screen still leaves three.
const messagesFor = ({ occasion, relationship }: GiftRequest) => [
  `Happy ${occasion}! I am lucky to have you as my ${relationship}.`,
  `Wishing you a wonderful ${occasion}, dear ${relationship}.`,
  `Sending you the warmest wishes on this ${occasion}.`,
  `Here is to you and this ${occasion}. Enjoy every moment!`,
  `A small gift for a big ${occasion}. Thank you for being you.`,
  `Celebrating this ${occasion} and everything you mean to me.`,
];

export class FakeGenerator implements MessageGenerator {
  // Not the real prompt's version, so fake answers never fill its cache.
  readonly promptVersion = 'fake.v1';

  constructor(private readonly mode: FakeMode) {}

  generate(
    request: GiftRequest,
    { signal }: { signal: AbortSignal },
  ): Promise<GeneratedMessages> {
    switch (this.mode) {
      case 'ok':
        return Promise.resolve({
          texts: messagesFor(request)
            .filter((text) => !request.excludes(text))
            .slice(0, 3),
          model: MODEL,
        });
      case 'timeout':
        return new Promise((_resolve, reject) => {
          const fail = () => reject(new LlmTimeoutError());
          if (signal.aborted) fail();
          signal.addEventListener('abort', fail, { once: true });
        });
      case 'rate_limited':
        return Promise.reject(new LlmRateLimitedError());
      case 'server_error':
        return Promise.reject(new LlmUnavailableError());
      case 'invalid_output':
        return Promise.resolve({
          texts: [`Happy ${request.occasion}, [Name]!`],
          model: MODEL,
        });
      case 'unauthorized':
        return Promise.reject(new LlmConfigurationError());
    }
  }
}

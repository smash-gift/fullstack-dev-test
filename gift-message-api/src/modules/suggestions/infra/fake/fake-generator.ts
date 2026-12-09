import type {
  GeneratedMessages,
  MessageGenerator,
} from '../../application/ports/message-generator.port.js';
import type { GiftRequest } from '../../domain/gift-request.js';
import {
  LlmConfigurationError,
  LlmRateLimitedError,
  LlmTimeoutError,
  LlmUnavailableError,
} from '../../domain/llm.errors.js';
import type { FakeMode } from './fake-generator.types.js';

const MODEL = 'fake';

type Answer = (
  request: GiftRequest,
  signal: AbortSignal,
) => Promise<GeneratedMessages>;

const ANSWERS: Record<FakeMode, Answer> = {
  ok: (request) =>
    Promise.resolve({ texts: freshMessages(request), model: MODEL }),
  timeout: (_request, signal) => waitForAbort(signal),
  rate_limited: () => Promise.reject(new LlmRateLimitedError()),
  server_error: () => Promise.reject(new LlmUnavailableError()),
  invalid_output: (request) =>
    Promise.resolve({
      texts: [`Happy ${request.occasion}, [Name]!`],
      model: MODEL,
    }),
  unauthorized: () => Promise.reject(new LlmConfigurationError()),
};

export class FakeGenerator implements MessageGenerator {
  // Not the real prompt's version, so fake answers never fill its cache.
  readonly promptVersion = 'fake.v1';

  constructor(private readonly mode: FakeMode) {}

  generate(
    request: GiftRequest,
    { signal }: { signal: AbortSignal },
  ): Promise<GeneratedMessages> {
    return ANSWERS[this.mode](request, signal);
  }
}

// Six messages, so excluding the three on screen still leaves three.
function freshMessages(request: GiftRequest): string[] {
  const { occasion, relationship } = request;
  return [
    `Happy ${occasion}! I am lucky to have you as my ${relationship}.`,
    `Wishing you a wonderful ${occasion}, dear ${relationship}.`,
    `Sending you the warmest wishes on this ${occasion}.`,
    `Here is to you and this ${occasion}. Enjoy every moment!`,
    `A small gift for a big ${occasion}. Thank you for being you.`,
    `Celebrating this ${occasion} and everything you mean to me.`,
  ]
    .filter((text) => !request.excludes(text))
    .slice(0, 3);
}

// Hangs like a provider that never answers, until the attempt times out.
function waitForAbort(signal: AbortSignal): Promise<never> {
  return new Promise((_resolve, reject) => {
    const fail = () => reject(new LlmTimeoutError());
    if (signal.aborted) fail();
    signal.addEventListener('abort', fail, { once: true });
  });
}

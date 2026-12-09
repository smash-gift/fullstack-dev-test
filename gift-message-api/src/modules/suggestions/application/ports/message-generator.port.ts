import type { GiftRequest } from '../../domain/gift-request.js';

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface GeneratedMessages {
  texts: string[];
  model: string;
  usage?: TokenUsage;
}

export interface MessageGenerator {
  // A property, not part of the result: the cache key needs it before the call.
  readonly promptVersion: string;
  generate(
    request: GiftRequest,
    options: { signal: AbortSignal },
  ): Promise<GeneratedMessages>;
}

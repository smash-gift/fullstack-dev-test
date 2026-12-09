import type { Logger } from '../../../shared/logging/logger.port.js';
import type { Clock, Sleep } from '../../../shared/time/time.port.js';
import type { RateLimiter } from '../../rate-limit/application/ports/rate-limiter.port.js';
import type { GiftRequestInput } from '../domain/gift-request.types.js';
import type { LlmError } from '../domain/llm.errors.js';
import type {
  GeneratedMessages,
  MessageGenerator,
} from './ports/message-generator.port.js';
import type { SuggestionCache } from './ports/suggestion-cache.port.js';

export interface Pricing {
  inputPerMillion: number;
  outputPerMillion: number;
}

export interface SuggestMessagesConfig {
  attemptTimeoutMs: number;
  totalBudgetMs: number;
  maxAttempts: number;
  cacheTtlSeconds: number;
  pricing?: Pricing;
}

export interface SuggestMessagesDeps {
  generator: MessageGenerator;
  cache: SuggestionCache;
  rateLimiter: RateLimiter;
  logger: Logger;
  clock: Clock;
  sleep: Sleep;
  config: SuggestMessagesConfig;
}

export interface SuggestMessagesCommand {
  input: GiftRequestInput;
  uid: string;
  requestId: string;
}

export type SuggestionSource = 'llm' | 'cache' | 'fallback';

export interface SuggestMessagesResult {
  requestId: string;
  source: SuggestionSource;
  suggestions: { id: string; text: string }[];
}

// What happened to one request: the result and the log line come from it.
export interface Outcome {
  source: SuggestionSource;
  texts: readonly string[];
  attempts?: number;
  generated?: GeneratedMessages;
  failure?: LlmError;
}

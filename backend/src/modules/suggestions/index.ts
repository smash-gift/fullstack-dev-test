// Public API of the `suggestions` module: only domain and application are exported.
export * from './domain/index.js';
export type { FallbackProvider, FallbackRequest } from './application/ports/fallback-provider.js';
export { SuggestMessages } from './application/suggest-messages.js';
export type { SuggestMessagesDeps } from './application/suggest-messages.js';
export type {
  QuotaExceeded,
  SuggestMessagesInput,
  SuggestMessagesOutput,
  SuggestionSource,
} from './application/suggest-messages-dto.js';
export type { TenantSnapshot } from './application/tenant-snapshot.js';
export {
  countsTowardBreaker,
  GENERATION_FAILURE_REASONS,
  isTransientFailure,
} from './application/ports/message-generator.js';
export type {
  GeneratedMessages,
  GenerateOptions,
  GenerationFailure,
  GenerationFailureReason,
  GenerationRequest,
  MessageGenerator,
  TokenUsage,
} from './application/ports/message-generator.js';
export type { GenerationLock, LockHandle } from './application/ports/generation-lock.js';
export type { SuggestionCache, SuggestionCacheKey } from './application/ports/suggestion-cache.js';
export type {
  SuggestionHistoryEntry,
  SuggestionHistoryRepository,
} from './application/ports/suggestion-history-repository.js';
export type { QuotaDecision, QuotaTicket, UsageQuota } from './application/ports/usage-quota.js';
export type {
  DependencyName,
  DependencyOperations,
  DependencyOperation,
  UseCaseEvents,
} from './application/ports/use-case-events.js';

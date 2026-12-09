import type { RateLimitSettings } from '../modules/rate-limit/domain/rate-limit.types.js';
import type { SuggestMessagesConfig } from '../modules/suggestions/application/suggest-messages.types.js';
import type { FakeMode } from '../modules/suggestions/infra/fake/fake-generator.types.js';
import type { OpenAiSettings } from '../modules/suggestions/infra/openai/openai.types.js';

export type LlmConfig =
  | { provider: 'openai'; openAi: OpenAiSettings }
  | { provider: 'fake'; fakeMode: FakeMode };

export interface AppConfig {
  llm: LlmConfig;
  suggestMessages: SuggestMessagesConfig;
  rateLimit: RateLimitSettings;
}

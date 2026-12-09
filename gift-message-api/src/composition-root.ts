import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import OpenAI from 'openai';
import type { LlmConfig } from './config/app-config.types.js';
import { loadConfig } from './config/load-config.js';
import { openAiApiKey } from './config/params.js';
import { FirebaseTokenVerifier } from './modules/auth/infra/firebase-token-verifier.js';
import { FirestoreRateLimiter } from './modules/rate-limit/infra/firestore-rate-limiter.js';
import type { MessageGenerator } from './modules/suggestions/application/ports/message-generator.port.js';
import { FakeGenerator } from './modules/suggestions/infra/fake/fake-generator.js';
import { FirestoreSuggestionCache } from './modules/suggestions/infra/firestore/firestore-suggestion-cache.js';
import { OpenAiGenerator } from './modules/suggestions/infra/openai/openai-generator.js';
import { createSuggestionsModule } from './modules/suggestions/suggestions.module.js';
import { firebaseLogger } from './shared/logging/firebase-logger.js';

const clock = { now: () => Date.now() };
const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export const suggestionsHandler = createSuggestionsModule(
  firebaseLogger,
  buildSuggestionsDeps,
).handler;

// Reads params and secrets, so the module calls it on the first request: they
// have no value while the Firebase CLI loads the code to find the functions.
function buildSuggestionsDeps() {
  const config = loadConfig();
  const generator = createGenerator(config.llm);
  // Last, so a failure above leaves no app behind for the next attempt.
  const app = initializeApp();
  const db = getFirestore(app);
  return {
    generator,
    cache: new FirestoreSuggestionCache(db, clock),
    rateLimiter: new FirestoreRateLimiter(db, clock, config.rateLimit),
    tokenVerifier: new FirebaseTokenVerifier(getAuth(app)),
    logger: firebaseLogger,
    clock,
    sleep,
    config: config.suggestMessages,
  };
}

// Exported for the evals script, so it runs the same generator as the function.
export function createGenerator(llm: LlmConfig): MessageGenerator {
  if (llm.provider === 'fake') return new FakeGenerator(llm.fakeMode);
  const client = new OpenAI({ apiKey: openAiApiKey.value() });
  return new OpenAiGenerator(client, llm.openAi);
}

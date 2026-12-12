import { GoogleGenAI } from '@google/genai';
import type { MessageGenerator } from '../modules/suggestions/application/ports/message-generator.js';
import { GeminiMessageGenerator } from '../modules/suggestions/adapters/out/gemini/gemini-message-generator.js';
import type {
  GeminiLogger,
  GeminiModels,
} from '../modules/suggestions/adapters/out/gemini/gemini-message-generator.js';
import {
  RESILIENCE_DEFAULTS,
  attemptBackstopMs,
  ResilientMessageGenerator,
} from '../modules/suggestions/adapters/out/gemini/resilient-message-generator.js';
import type { ResilienceConfig } from '../modules/suggestions/adapters/out/gemini/resilient-message-generator.js';
import { DisabledMessageGenerator } from '../modules/suggestions/adapters/out/llm/disabled-message-generator.js';
import type { AppConfig } from '../modules/shared/platform/config.js';

export interface MessageGeneratorDeps {
  // `info` carries metric lines (same `info('metric', {...})` shape as LogUseCaseEvents).
  readonly logger: GeminiLogger & {
    info(event: string, fields: Readonly<Record<string, string>>): void;
  };
  // Tagged on the circuit_state log: the breaker is per replica, so the state is only meaningful
  // with the replica it belongs to.
  readonly replicaId: string;
  // Overrides of the resilience numbers (deadline, retries, breaker, bulkhead); defaults are
  // RESILIENCE_DEFAULTS. No env vars: tuning is a code/composition decision.
  readonly resilience?: Partial<ResilienceConfig>;
  /** Test seam: lets tests avoid building a real SDK client. */
  readonly createModels?: (apiKey: string) => GeminiModels;
}

// The SDK reads the environment at runtime: GOOGLE_GENAI_USE_VERTEXAI / _ENTERPRISE switch it to
// Vertex, GOOGLE_GEMINI_BASE_URL sends requests AND the API key to another host, and
// GOOGLE_GENAI_API_VERSION changes the API. Pinning all three explicitly makes those variables
// inert. 'v1' is the SDK's own default for the Gemini API (GOOGLE_AI_API_DEFAULT_VERSION).
//
// No `httpOptions.retryOptions` on purpose: cockatiel owns retries (task 6.1), and SDK retries on
// top would multiply attempts and blow the overall deadline.
const createGeminiModels = (apiKey: string): GeminiModels =>
  new GoogleGenAI({
    apiKey,
    vertexai: false,
    httpOptions: { baseUrl: 'https://generativelanguage.googleapis.com', apiVersion: 'v1' },
  }).models;

/**
 * The LLM_PROVIDER swap point of the composition root. Today only Gemini exists.
 *
 * Adding a provider: (1) add its value to the LLM_PROVIDER enum in shared/platform/config.ts,
 * (2) write an adapter implementing MessageGenerator under suggestions/adapters/out/<provider>/
 * and run the shared contract suite (adapters/out/llm/message-generator.contract.ts) against it,
 * (3) add a case below. The `never` check makes step 3 a compile error if forgotten. An unknown
 * value never reaches here: loadConfig rejects it at boot (ConfigError), before listening.
 */
export function createMessageGenerator(
  config: AppConfig,
  deps: MessageGeneratorDeps,
): MessageGenerator {
  const provider = config.LLM_PROVIDER;
  // Single-member union today, so the case is "always true" for the linter; it stops being so with
  // the second provider.
  switch (provider) {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    case 'gemini': {
      // No key is a supported mode: the app boots and every request is served by the fallback.
      if (config.GEMINI_API_KEY === undefined) {
        deps.logger.warn('LLM disabled: no GEMINI_API_KEY; every request is served from fallback');
        return new DisabledMessageGenerator();
      }
      const gemini = new GeminiMessageGenerator({
        models: (deps.createModels ?? createGeminiModels)(config.GEMINI_API_KEY),
        model: config.GEMINI_MODEL,
        logger: deps.logger,
        // Backstop above cockatiel's 4 s per-attempt timeout, which owns the deadline.
        timeoutMs: attemptBackstopMs(
          deps.resilience?.attemptTimeoutMs ?? RESILIENCE_DEFAULTS.attemptTimeoutMs,
        ),
      });
      // Called once per process (breaker and bulkhead state live in the decorator). The state
      // log carries the state name only.
      return new ResilientMessageGenerator({
        inner: gemini,
        ...(deps.resilience === undefined ? {} : { config: deps.resilience }),
        onCircuitStateChange: (state) => {
          deps.logger.info('metric', {
            metric: 'circuit_state',
            state,
            replicaId: deps.replicaId,
          });
        },
      });
    }
    default: {
      provider satisfies never;
      // Name the key only, like ConfigError: the value comes from the environment.
      throw new Error('Unsupported LLM_PROVIDER');
    }
  }
}

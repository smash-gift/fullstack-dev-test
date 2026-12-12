// Gemini adapter for the MessageGenerator port: maps the provider-neutral prompt onto
// `models.generateContent`, re-validates the answer and classifies every failure into the port's
// closed reason list. One attempt per call on purpose: retry, breaker and bulkhead live in the
// cockatiel policy that wraps this adapter (task 6.1), which decides using isTransientFailure().
import { ApiError, FinishReason, HarmBlockThreshold, HarmCategory, Type } from '@google/genai';
import type {
  GenerateContentParameters,
  GenerateContentResponse,
  GenerateContentResponseUsageMetadata,
  SafetySetting,
  Schema,
} from '@google/genai';
import { z } from 'zod';
import { err, ok } from '../../../../shared/kernel/index.js';
import type { Result } from '../../../../shared/kernel/index.js';
import type {
  GenerateOptions,
  GeneratedMessages,
  GenerationFailure,
  GenerationFailureReason,
  GenerationRequest,
  MessageGenerator,
  TokenUsage,
} from '../../../application/ports/message-generator.js';
import { GiftMessage, SuggestionSet } from '../../../domain/index.js';
import { buildPrompt, PROMPT_VERSION, RESPONSE_LIMITS } from '../llm/prompt-builder.js';
import type { Prompt } from '../llm/prompt-builder.js';

// Only the slice of the SDK this adapter uses, so tests hand in a mock and the composition root
// passes `new GoogleGenAI({ apiKey }).models`. The client must be built WITHOUT
// `httpOptions.retryOptions`: SDK-level retries would multiply with cockatiel's and blow the
// deadline (the SDK does not retry when that option is absent).
export interface GeminiModels {
  generateContent(params: GenerateContentParameters): Promise<GenerateContentResponse>;
}

// Same shape as the other adapters' loggers (pino-compatible wrapper in the root). Fields are
// bounded values only: never prompt text, labels, brand voice, model output or provider messages.
export interface GeminiLogger {
  warn(event: string, fields?: Readonly<Record<string, string | number>>): void;
  error(event: string, fields?: Readonly<Record<string, string | number>>): void;
}

export const GEMINI_DEFAULTS = {
  // Per attempt (design decision 4). The overall 10 s deadline is the caller's signal.
  timeoutMs: 4000,
  // 3 messages x 240 characters is ~200-400 tokens even for emoji-heavy pt-BR text; 1024 leaves
  // room for the JSON wrapper while capping the cost of a runaway answer.
  maxOutputTokens: 1024,
  // Gift messages should vary between Regenerate clicks, but stay on-brief.
  temperature: 0.9,
  // 2.5 Flash thinks by default: that adds seconds of latency (against a 4 s timeout) and billed
  // output tokens for a task that needs no reasoning. 0 turns it off; applied to Flash models
  // only (see the constructor).
  thinkingBudget: 0,
} as const;

export interface GeminiMessageGeneratorOptions {
  readonly models: GeminiModels;
  // From config (GEMINI_MODEL); no default here so the adapter cannot drift from the config.
  readonly model: string;
  readonly logger: GeminiLogger;
  readonly timeoutMs?: number;
  readonly maxOutputTokens?: number;
  readonly temperature?: number;
  readonly thinkingBudget?: number;
}

// Text harm categories only; the image/jailbreak ones are not accepted by the Gemini API for text
// models. Medium-and-above: a gift message has no legitimate need for borderline content.
const SAFETY_SETTINGS: readonly SafetySetting[] = [
  HarmCategory.HARM_CATEGORY_HARASSMENT,
  HarmCategory.HARM_CATEGORY_HATE_SPEECH,
  HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
  HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
].map((category) => ({ category, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE }));

// Constrained decoding makes a well-formed answer the norm; it is still re-validated below
// because the schema is best-effort (maxLength in particular is not always honoured). The SDK
// types the int64 limits as strings.
const RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['messages'],
  properties: {
    messages: {
      type: Type.ARRAY,
      minItems: String(RESPONSE_LIMITS.minItems),
      maxItems: String(RESPONSE_LIMITS.maxItems),
      items: { type: Type.STRING, maxLength: String(RESPONSE_LIMITS.maxLength) },
    },
  },
};

// Shape only. Per-message rules (length in code points, single paragraph, no control characters)
// and set rules (count, duplicates) are the domain's: GiftMessage/SuggestionSet decide, so the
// adapter cannot accept something the rest of the system would reject. Extra keys are ignored.
const answerSchema = z.object({ messages: z.array(z.string()) });

// Finish reasons that mean "the provider refused the content". Anything else that is not STOP
// (MAX_TOKENS, RECITATION, OTHER...) leaves no usable answer: invalid_output.
const SAFETY_FINISH: ReadonlySet<string> = new Set([
  FinishReason.SAFETY,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
]);

// Permanent and actionable by an operator (bad key, bad model name, request we built wrongly).
const ERROR_LEVEL: ReadonlySet<GenerationFailureReason> = new Set(['auth', 'unexpected']);

type LogFields = Record<string, string | number>;

interface Failed {
  readonly failure: GenerationFailure;
  readonly fields: LogFields;
}

const ABORTED = Symbol('aborted');

const billed = (meta: GenerateContentResponseUsageMetadata | undefined): TokenUsage | undefined =>
  meta === undefined
    ? undefined
    : {
        inputTokens: meta.promptTokenCount ?? 0,
        // Thinking tokens are billed at the output rate, so they belong to the tenant's cost.
        outputTokens: (meta.candidatesTokenCount ?? 0) + (meta.thoughtsTokenCount ?? 0),
      };

const failed = (
  reason: GenerationFailureReason,
  usage: TokenUsage | undefined,
  fields: LogFields = {},
): Failed => ({
  failure: usage === undefined ? { reason } : { reason, usage },
  fields,
});

// Errors from undici's fetch that mean "the network or the provider is unreachable right now".
// undici reports them as TypeError('fetch failed') with the system/undici code in `cause`.
const NETWORK_CODES: ReadonlySet<string> = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ETIMEDOUT',
  'EPIPE',
  'ENETUNREACH',
  'EHOSTUNREACH',
]);

const causeCode = (error: Error): string | undefined => {
  const cause: unknown = error.cause;
  if (typeof cause !== 'object' || cause === null || !('code' in cause)) return undefined;
  return typeof cause.code === 'string' ? cause.code : undefined;
};

// Only a recognisable network failure is transient. Any other TypeError is far more likely a bug
// (ours or the SDK's): retrying it would hide the bug behind an "outage" metric.
const isNetworkFailure = (error: unknown): boolean => {
  if (!(error instanceof TypeError)) return false;
  if (error.message === 'fetch failed') return true;
  const code = causeCode(error);
  return code !== undefined && (NETWORK_CODES.has(code) || code.startsWith('UND_ERR_'));
};

const retryInfoSchema = z.object({
  error: z.object({ details: z.array(z.object({ retryDelay: z.unknown().optional() }).loose()) }),
});

const RETRY_DELAY = /^(\d+(?:\.\d+)?)s$/;

// Gemini's 429 body (JSON in ApiError.message) may carry google.rpc.RetryInfo in error.details,
// e.g. { "retryDelay": "37s" }. Best effort: anything unexpected means "no hint", never a failure
// of the mapping. Only the resulting number is logged, never the body (it can quote the request).
function retryAfterMs(message: string): number | undefined {
  let body: unknown;
  try {
    body = JSON.parse(message);
  } catch {
    return undefined;
  }
  const parsed = retryInfoSchema.safeParse(body);
  if (!parsed.success) return undefined;
  for (const detail of parsed.data.error.details) {
    const match =
      typeof detail.retryDelay === 'string' ? RETRY_DELAY.exec(detail.retryDelay) : null;
    if (match?.[1] !== undefined) return Math.round(Number(match[1]) * 1000);
  }
  return undefined;
}

// Status only: the error message is the provider's JSON body, which can quote the request.
function classifyError(error: unknown): Failed {
  if (error instanceof ApiError) {
    const status = error.status;
    const fields = { status };
    if (status === 429) {
      const hint = retryAfterMs(error.message);
      return hint === undefined
        ? failed('rate_limited', undefined, fields)
        : {
            failure: { reason: 'rate_limited', retryAfterMs: hint },
            fields: { ...fields, retryAfterMs: hint },
          };
    }
    if (status === 408 || status === 504) return failed('timeout', undefined, fields);
    // Only the statuses that mean "try again later". 501/505 and unknown 5xx are configuration or
    // protocol problems that another attempt cannot fix.
    if (status === 500 || status === 502 || status === 503) {
      return failed('unavailable', undefined, fields);
    }
    if (status === 401 || status === 403) return failed('auth', undefined, fields);
    // The Gemini API answers a wrong key with 400 INVALID_ARGUMENT + reason API_KEY_INVALID; it
    // must count as auth (breaker, operator alert), not as a request we built wrongly. The message
    // is inspected for that marker only, never logged.
    if (status === 400 && error.message.includes('API_KEY_INVALID')) {
      return failed('auth', undefined, fields);
    }
    return failed('unexpected', undefined, fields);
  }
  if (isNetworkFailure(error)) return failed('unavailable', undefined);
  return failed('unexpected', undefined);
}

function interpret(response: GenerateContentResponse): Result<GeneratedMessages, Failed> {
  const usage = billed(response.usageMetadata);
  const blockReason = response.promptFeedback?.blockReason;
  if (blockReason !== undefined) return err(failed('safety', usage, { blockReason }));

  const candidate = response.candidates?.[0];
  if (candidate === undefined) return err(failed('invalid_output', usage));
  const finishReason = candidate.finishReason;
  if (finishReason !== undefined && SAFETY_FINISH.has(finishReason)) {
    return err(failed('safety', usage, { finishReason }));
  }
  if (finishReason !== undefined && finishReason !== FinishReason.STOP) {
    return err(failed('invalid_output', usage, { finishReason }));
  }

  // An answer the domain rejects was still billed: usage travels with invalid_output.
  const invalid = err(failed('invalid_output', usage));
  let json: unknown;
  try {
    // The SDK getter may console.warn about non-text parts; that warning names part fields only,
    // never the model's text, so it does not leak content into the logs.
    json = JSON.parse(response.text ?? '');
  } catch {
    return invalid;
  }
  const shape = answerSchema.safeParse(json);
  if (!shape.success) return invalid;
  const messages: GiftMessage[] = [];
  for (const text of shape.data.messages) {
    const message = GiftMessage.create(text);
    if (!message.ok) return invalid;
    messages.push(message.value);
  }
  const set = SuggestionSet.create(messages);
  if (!set.ok) return invalid;
  return ok({ messages: set.value, usage: usage ?? { inputTokens: 0, outputTokens: 0 } });
}

export class GeminiMessageGenerator implements MessageGenerator {
  readonly promptVersion = PROMPT_VERSION;
  private readonly models: GeminiModels;
  private readonly model: string;
  private readonly logger: GeminiLogger;
  private readonly timeoutMs: number;
  private readonly maxOutputTokens: number;
  private readonly temperature: number;
  // Undefined: leave thinking at the model's default (no thinkingConfig sent).
  private readonly thinkingBudget: number | undefined;

  constructor(options: GeminiMessageGeneratorOptions) {
    this.models = options.models;
    this.model = options.model;
    this.logger = options.logger;
    this.timeoutMs = options.timeoutMs ?? GEMINI_DEFAULTS.timeoutMs;
    this.maxOutputTokens = options.maxOutputTokens ?? GEMINI_DEFAULTS.maxOutputTokens;
    this.temperature = options.temperature ?? GEMINI_DEFAULTS.temperature;
    // Budget 0 ("thinking off") is only accepted by the Flash family (2.5 Pro requires >= 128 and
    // rejects 0 with a 400), so the default applies to Flash models only; any other model keeps
    // its own default unless a budget is configured explicitly.
    this.thinkingBudget =
      options.thinkingBudget ??
      (/flash/i.test(options.model) ? GEMINI_DEFAULTS.thinkingBudget : undefined);
  }

  async generate(
    request: GenerationRequest,
    options: GenerateOptions = {},
  ): Promise<Result<GeneratedMessages, GenerationFailure>> {
    const outcome = await this.attempt(request, options.signal);
    if (outcome.ok) return outcome;
    const { failure, fields } = outcome.error;
    const level = ERROR_LEVEL.has(failure.reason) ? 'error' : 'warn';
    this.logger[level]('gemini_generation_failed', {
      reason: failure.reason,
      ...fields,
      model: this.model,
    });
    return err(failure);
  }

  private async attempt(
    request: GenerationRequest,
    callerSignal: AbortSignal | undefined,
  ): Promise<Result<GeneratedMessages, Failed>> {
    // Nothing to cancel yet: skip the call (and its cost) rather than start one we will drop.
    // A caller abort maps to 'timeout' too: in practice it is the caller's deadline (cockatiel's
    // per-attempt timeout or the overall 10 s), and 'timeout' is what retry/breaker expect there.
    if (callerSignal?.aborted === true) return err(failed('timeout', undefined));

    // Built before any timer or listener exists and outside every catch: a builder bug is ours,
    // so it rejects (the use case reports 'unexpected') instead of passing for a provider outage.
    const prompt = buildPrompt(request);

    // One controller for both deadlines (ours and the caller's), handed to the SDK so it aborts
    // the fetch. The race below enforces the deadline even if a client ignores the signal: the
    // port promises callers (single-flight followers) a bounded wait. With cockatiel in front
    // (6.1), its Cooperative timeout owns the per-attempt deadline through the signal; ours is a
    // backstop and must be >= cockatiel's so it never fires first.
    // Accepted loss: if the provider answers after we gave up, that billed usage is not reported.
    const controller = new AbortController();
    const abort = (): void => {
      controller.abort();
    };
    const timer = setTimeout(abort, this.timeoutMs);
    callerSignal?.addEventListener('abort', abort, { once: true });
    const aborted = new Promise<typeof ABORTED>((resolve) => {
      controller.signal.addEventListener(
        'abort',
        () => {
          resolve(ABORTED);
        },
        { once: true },
      );
    });

    try {
      const call = this.send(prompt, controller.signal);
      // Settling into a value (instead of letting `call` reject) also means a rejection that
      // arrives after we gave up never becomes an unhandled rejection.
      const settled = await Promise.race([
        call.then(
          (response) => ({ response }),
          (error: unknown) => ({ error }),
        ),
        aborted,
      ]);
      if (settled === ABORTED) return err(failed('timeout', undefined));
      if ('error' in settled) {
        // An AbortError after our abort is the timeout, not a provider failure.
        return err(
          controller.signal.aborted ? failed('timeout', undefined) : classifyError(settled.error),
        );
      }
      return interpret(settled.response);
    } finally {
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort', abort);
    }
  }

  private send(prompt: Prompt, signal: AbortSignal): Promise<GenerateContentResponse> {
    try {
      return this.models.generateContent({
        model: this.model,
        contents: prompt.userContent,
        config: {
          systemInstruction: prompt.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
          safetySettings: [...SAFETY_SETTINGS],
          maxOutputTokens: this.maxOutputTokens,
          temperature: this.temperature,
          ...(this.thinkingBudget === undefined
            ? {}
            : { thinkingConfig: { thinkingBudget: this.thinkingBudget } }),
          // The SDK would otherwise re-send the request on a CONTINUATION finish: extra billed
          // calls outside the retry policy and the deadline.
          automaticContinuation: false,
          abortSignal: signal,
        },
      });
    } catch (error) {
      // A client that throws synchronously must still end up as an Err, never a rejection.
      return Promise.reject(error instanceof Error ? error : new Error('generateContent threw'));
    }
  }
}

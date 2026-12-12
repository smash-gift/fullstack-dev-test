import {
  ApiError,
  BlockedReason,
  FinishReason,
  GenerateContentResponse,
  GenerateContentResponsePromptFeedback,
  GenerateContentResponseUsageMetadata,
  HarmBlockThreshold,
  HarmCategory,
  Type,
} from '@google/genai';
import type { GenerateContentParameters } from '@google/genai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isTransientFailure } from '../../../application/ports/message-generator.js';
import type {
  GenerationFailureReason,
  GenerationRequest,
  TokenUsage,
} from '../../../application/ports/message-generator.js';
import { SENTINEL, unwrap, unwrapErr } from '../../../domain/testing.js';
import { contractRequest, runMessageGeneratorContract } from '../llm/message-generator.contract.js';
import { buildPrompt, PROMPT_VERSION } from '../llm/prompt-builder.js';
import { GEMINI_DEFAULTS, GeminiMessageGenerator } from './gemini-message-generator.js';
import type {
  GeminiLogger,
  GeminiMessageGeneratorOptions,
  GeminiModels,
} from './gemini-message-generator.js';

// The real SDK class is used for responses so `response.text` runs the SDK's own getter (the
// adapter must not depend on a shape a hand-written object happens to have).
const response = (init: Partial<GenerateContentResponse>): GenerateContentResponse =>
  Object.assign(new GenerateContentResponse(), init);

const usage = (
  init: Partial<GenerateContentResponseUsageMetadata>,
): GenerateContentResponseUsageMetadata =>
  Object.assign(new GenerateContentResponseUsageMetadata(), init);

const blocked = (blockReason: BlockedReason): GenerateContentResponsePromptFeedback =>
  Object.assign(new GenerateContentResponsePromptFeedback(), { blockReason });

const USAGE = usage({ promptTokenCount: 120, candidatesTokenCount: 45 });
const BILLED: TokenUsage = { inputTokens: 120, outputTokens: 45 };

const answer = (
  body: unknown,
  finishReason: FinishReason = FinishReason.STOP,
  usageMetadata: GenerateContentResponse['usageMetadata'] = USAGE,
): GenerateContentResponse =>
  response({
    candidates: [
      {
        content: {
          role: 'model',
          parts: [{ text: typeof body === 'string' ? body : JSON.stringify(body) }],
        },
        finishReason,
      },
    ],
    usageMetadata,
  });

const THREE = ['Happy birthday, dear friend!', 'Cheers to another great year!', 'Enjoy your day!'];

class RecordingLogger implements GeminiLogger {
  readonly lines: { level: 'warn' | 'error'; event: string; fields: unknown }[] = [];
  warn(event: string, fields?: Readonly<Record<string, string | number>>): void {
    this.lines.push({ level: 'warn', event, fields });
  }
  error(event: string, fields?: Readonly<Record<string, string | number>>): void {
    this.lines.push({ level: 'error', event, fields });
  }
}

type Outcome = GenerateContentResponse | Error | (() => Promise<GenerateContentResponse>);

type Overrides = Partial<
  Pick<GeminiMessageGeneratorOptions, 'timeoutMs' | 'model' | 'thinkingBudget'>
>;

const setup = (outcome: Outcome = answer({ messages: THREE }), overrides: Overrides = {}) => {
  const calls: GenerateContentParameters[] = [];
  let next = outcome;
  const models: GeminiModels = {
    generateContent: (params) => {
      calls.push(params);
      if (typeof next === 'function') return next();
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    },
  };
  const logger = new RecordingLogger();
  const generator = new GeminiMessageGenerator({
    models,
    model: 'gemini-test-flash',
    logger,
    ...overrides,
  });
  return {
    generator,
    calls,
    logger,
    set: (o: Outcome) => {
      next = o;
    },
  };
};

const apiError = (status: number, message = `provider said ${SENTINEL}`) =>
  new ApiError({ status, message });

afterEach(() => {
  vi.useRealTimers();
});

runMessageGeneratorContract('GeminiMessageGenerator x mocked SDK', () => {
  const s = setup();
  return {
    generator: s.generator,
    arrangeSuccess: () => {
      s.set(answer({ messages: THREE }));
    },
    arrangeFailure: () => {
      s.set(apiError(503));
    },
  };
});

describe('GeminiMessageGenerator: success', () => {
  it('maps the JSON answer onto a SuggestionSet and reports billed tokens', async () => {
    const { generator } = setup();
    const value = unwrap(await generator.generate(contractRequest()));
    expect(value.messages.items.map((m) => m.text)).toEqual(THREE);
    expect(value.usage).toEqual(BILLED);
  });

  it('counts thinking tokens as output (they are billed as output)', async () => {
    const { generator } = setup(
      answer(
        { messages: THREE },
        FinishReason.STOP,
        usage({ promptTokenCount: 120, candidatesTokenCount: 45, thoughtsTokenCount: 10 }),
      ),
    );
    expect(unwrap(await generator.generate(contractRequest())).usage).toEqual({
      inputTokens: 120,
      outputTokens: 55,
    });
  });

  it('reports zero usage when the provider omits usage metadata', async () => {
    const withoutUsage = answer({ messages: THREE });
    delete withoutUsage.usageMetadata;
    const { generator } = setup(withoutUsage);
    expect(unwrap(await generator.generate(contractRequest())).usage).toEqual({
      inputTokens: 0,
      outputTokens: 0,
    });
  });

  it('accepts two messages (the domain minimum)', async () => {
    const { generator } = setup(answer({ messages: THREE.slice(0, 2) }));
    expect(unwrap(await generator.generate(contractRequest())).messages.size).toBe(2);
  });

  it('exposes the prompt builder version', () => {
    expect(setup().generator.promptVersion).toBe(PROMPT_VERSION);
  });
});

describe('GeminiMessageGenerator: request', () => {
  it('sends the prompt, the configured model and the output constraints', async () => {
    const { generator, calls } = setup();
    const request = contractRequest();
    await generator.generate(request);
    const prompt = buildPrompt(request);
    expect(calls).toHaveLength(1);
    const [params] = calls;
    expect(params?.model).toBe('gemini-test-flash');
    expect(params?.contents).toBe(prompt.userContent);
    expect(params?.config).toMatchObject({
      systemInstruction: prompt.systemInstruction,
      responseMimeType: 'application/json',
      maxOutputTokens: GEMINI_DEFAULTS.maxOutputTokens,
      temperature: GEMINI_DEFAULTS.temperature,
      thinkingConfig: { thinkingBudget: GEMINI_DEFAULTS.thinkingBudget },
      automaticContinuation: false,
      responseSchema: {
        type: Type.OBJECT,
        required: ['messages'],
        properties: {
          messages: {
            type: Type.ARRAY,
            minItems: '2',
            maxItems: '3',
            items: { type: Type.STRING, maxLength: '240' },
          },
        },
      },
    });
    expect(params?.config?.abortSignal).toBeInstanceOf(AbortSignal);
  });

  it('blocks medium-and-above harm in every text category', async () => {
    const { generator, calls } = setup();
    await generator.generate(contractRequest());
    const settings = calls[0]?.config?.safetySettings ?? [];
    expect(settings.map((s) => s.category).sort()).toEqual(
      [
        HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
        HarmCategory.HARM_CATEGORY_HARASSMENT,
        HarmCategory.HARM_CATEGORY_HATE_SPEECH,
        HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
      ].sort(),
    );
    for (const s of settings) expect(s.threshold).toBe(HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE);
  });

  it('pins the adapter defaults (4 s per attempt, thinking off, bounded output)', () => {
    // The model name is not defaulted here: it comes from config (GEMINI_MODEL, Flash by default).
    expect(GEMINI_DEFAULTS).toEqual({
      timeoutMs: 4000,
      maxOutputTokens: 1024,
      temperature: 0.9,
      thinkingBudget: 0,
    });
  });

  it('does not send a thinking budget to a non-Flash model (0 is only valid on Flash)', async () => {
    const { generator, calls } = setup(undefined, { model: 'gemini-2.5-pro' });
    await generator.generate(contractRequest());
    expect(calls[0]?.config?.thinkingConfig).toBeUndefined();
  });

  it('sends an explicitly configured thinking budget whatever the model', async () => {
    const { generator, calls } = setup(undefined, { model: 'gemini-2.5-pro', thinkingBudget: 128 });
    await generator.generate(contractRequest());
    expect(calls[0]?.config?.thinkingConfig).toEqual({ thinkingBudget: 128 });
  });

  it('lets a prompt-builder bug surface as a rejection (programming error), not a provider failure', async () => {
    const { generator, calls } = setup();
    // A malformed request only code in this repository could build: describe() is missing.
    const broken = { ...contractRequest(), occasion: {} } as unknown as GenerationRequest;
    await expect(generator.generate(broken)).rejects.toBeInstanceOf(TypeError);
    expect(calls).toHaveLength(0);
  });
});

interface Row {
  readonly name: string;
  readonly outcome: Outcome;
  readonly reason: GenerationFailureReason;
  readonly usage?: TokenUsage;
  readonly level: 'warn' | 'error';
}

// One row per line of the Gemini error table (docs/plano-teste-smash.md), plus the neighbours that
// share its classification. `transient` is derived from the reason, so each row also pins the
// retry decision task 6.1 will make.
const ROWS: readonly Row[] = [
  { name: '429 RESOURCE_EXHAUSTED', outcome: apiError(429), reason: 'rate_limited', level: 'warn' },
  { name: '500 INTERNAL', outcome: apiError(500), reason: 'unavailable', level: 'warn' },
  { name: '502 bad gateway', outcome: apiError(502), reason: 'unavailable', level: 'warn' },
  { name: '503 UNAVAILABLE', outcome: apiError(503), reason: 'unavailable', level: 'warn' },
  { name: '501 NOT_IMPLEMENTED', outcome: apiError(501), reason: 'unexpected', level: 'error' },
  { name: '505 HTTP version', outcome: apiError(505), reason: 'unexpected', level: 'error' },
  { name: '504 DEADLINE_EXCEEDED', outcome: apiError(504), reason: 'timeout', level: 'warn' },
  { name: '400 INVALID_ARGUMENT', outcome: apiError(400), reason: 'unexpected', level: 'error' },
  {
    name: '400 API_KEY_INVALID',
    outcome: apiError(400, `{"reason":"API_KEY_INVALID"} ${SENTINEL}`),
    reason: 'auth',
    level: 'error',
  },
  { name: '401 UNAUTHENTICATED', outcome: apiError(401), reason: 'auth', level: 'error' },
  { name: '403 PERMISSION_DENIED', outcome: apiError(403), reason: 'auth', level: 'error' },
  { name: '404 model not found', outcome: apiError(404), reason: 'unexpected', level: 'error' },
  {
    // undici's shape: a fixed message, the details (host, address) in `cause`.
    name: 'network failure (fetch failed)',
    outcome: new TypeError('fetch failed', { cause: new Error(`connect ${SENTINEL}`) }),
    reason: 'unavailable',
    level: 'warn',
  },
  {
    name: 'network failure (cause carries a network code)',
    outcome: new TypeError(`terminated ${SENTINEL}`, {
      cause: Object.assign(new Error('socket'), { code: 'ECONNRESET' }),
    }),
    reason: 'unavailable',
    level: 'warn',
  },
  {
    name: 'generic TypeError (a bug, not an outage)',
    outcome: new TypeError(`Cannot read properties of undefined ${SENTINEL}`),
    reason: 'unexpected',
    level: 'error',
  },
  {
    name: 'unknown error',
    outcome: new Error(`boom ${SENTINEL}`),
    reason: 'unexpected',
    level: 'error',
  },
  {
    name: 'finishReason SAFETY',
    outcome: answer({ messages: [SENTINEL] }, FinishReason.SAFETY),
    reason: 'safety',
    usage: BILLED,
    level: 'warn',
  },
  {
    name: 'finishReason PROHIBITED_CONTENT',
    outcome: answer('', FinishReason.PROHIBITED_CONTENT),
    reason: 'safety',
    usage: BILLED,
    level: 'warn',
  },
  {
    name: 'promptFeedback.blockReason SAFETY',
    outcome: response({
      promptFeedback: blocked(BlockedReason.SAFETY),
      usageMetadata: usage({ promptTokenCount: 80 }),
    }),
    reason: 'safety',
    usage: { inputTokens: 80, outputTokens: 0 },
    level: 'warn',
  },
  {
    name: 'finishReason MAX_TOKENS (truncated JSON)',
    outcome: answer('{"messages": ["Happy', FinishReason.MAX_TOKENS),
    reason: 'invalid_output',
    usage: BILLED,
    level: 'warn',
  },
  {
    name: 'invalid JSON',
    outcome: answer(`not json ${SENTINEL}`),
    reason: 'invalid_output',
    usage: BILLED,
    level: 'warn',
  },
  {
    name: 'schema violation (wrong key)',
    outcome: answer({ msgs: THREE }),
    reason: 'invalid_output',
    usage: BILLED,
    level: 'warn',
  },
  {
    name: 'schema violation (non-string item)',
    outcome: answer({ messages: ['Happy birthday!', 42] }),
    reason: 'invalid_output',
    usage: BILLED,
    level: 'warn',
  },
  {
    name: 'a single item',
    outcome: answer({ messages: ['Happy birthday!'] }),
    reason: 'invalid_output',
    usage: BILLED,
    level: 'warn',
  },
  {
    name: 'four items',
    outcome: answer({ messages: [...THREE, 'One more!'] }),
    reason: 'invalid_output',
    usage: BILLED,
    level: 'warn',
  },
  {
    name: 'text over the length limit',
    outcome: answer({ messages: ['Fine message', 'x'.repeat(241)] }),
    reason: 'invalid_output',
    usage: BILLED,
    level: 'warn',
  },
  {
    name: 'newline inside a message',
    outcome: answer({ messages: ['Fine message', `line one\n${SENTINEL}`] }),
    reason: 'invalid_output',
    usage: BILLED,
    level: 'warn',
  },
  {
    name: 'duplicate messages',
    outcome: answer({ messages: ['Same text', 'same text'] }),
    reason: 'invalid_output',
    usage: BILLED,
    level: 'warn',
  },
  {
    name: 'no candidates at all',
    outcome: response({ usageMetadata: usage({ promptTokenCount: 80 }) }),
    reason: 'invalid_output',
    usage: { inputTokens: 80, outputTokens: 0 },
    level: 'warn',
  },
];

describe('GeminiMessageGenerator: Gemini error table', () => {
  it.each(ROWS)('$name -> $reason', async (row) => {
    const { generator, logger } = setup(row.outcome);
    const failure = unwrapErr(await generator.generate(contractRequest()));
    expect(failure.reason).toBe(row.reason);
    expect(failure.usage).toEqual(row.usage);
    expect(logger.lines).toHaveLength(1);
    expect(logger.lines[0]?.level).toBe(row.level);
    expect(logger.lines[0]?.fields).toMatchObject({ reason: row.reason });
    // Provider messages and model text can echo the prompt or user labels: never logged.
    expect(JSON.stringify(logger.lines)).not.toContain(SENTINEL);
  });

  it('logs the HTTP status and the model, not the provider message', async () => {
    const { generator, logger } = setup(apiError(403));
    await generator.generate(contractRequest());
    expect(logger.lines[0]?.fields).toEqual({
      reason: 'auth',
      status: 403,
      model: 'gemini-test-flash',
    });
  });

  // The real 429 body: google.rpc.RetryInfo inside error.details carries the provider's hint.
  const quota429 = (details: unknown) =>
    apiError(
      429,
      JSON.stringify({
        error: { code: 429, message: SENTINEL, status: 'RESOURCE_EXHAUSTED', details },
      }),
    );
  const retryInfo = (retryDelay: unknown) => [
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [] },
    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay },
  ];

  it.each([
    ['whole seconds', quota429(retryInfo('37s')), 37000],
    ['fractional seconds', quota429(retryInfo('1.5s')), 1500],
  ])('carries the 429 retry hint in ms (%s) and logs only the number', async (_n, error, ms) => {
    const { generator, logger } = setup(error);
    const failure = unwrapErr(await generator.generate(contractRequest()));
    expect(failure).toEqual({ reason: 'rate_limited', retryAfterMs: ms });
    expect(logger.lines[0]?.fields).toEqual({
      reason: 'rate_limited',
      status: 429,
      retryAfterMs: ms,
      model: 'gemini-test-flash',
    });
    expect(JSON.stringify(logger.lines)).not.toContain(SENTINEL);
  });

  it.each([
    ['no details', quota429(undefined)],
    ['no RetryInfo', quota429([{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure' }])],
    ['malformed delay', quota429(retryInfo('soon'))],
    ['negative delay', quota429(retryInfo('-3s'))],
    ['non-string delay', quota429(retryInfo(37))],
    ['body is not JSON', apiError(429, `rate limited ${SENTINEL}`)],
    ['details not an array', quota429({ retryDelay: '5s' })],
  ])('omits the retry hint when it is absent or malformed (%s)', async (_n, error) => {
    const { generator } = setup(error);
    expect(unwrapErr(await generator.generate(contractRequest()))).toEqual({
      reason: 'rate_limited',
    });
  });

  it('turns a synchronous throw from the SDK into an Err instead of a rejection', async () => {
    const { generator } = setup(() => {
      throw new Error('sync boom');
    });
    expect(unwrapErr(await generator.generate(contractRequest())).reason).toBe('unexpected');
  });
});

describe('GeminiMessageGenerator: deadline and abort', () => {
  const hanging = (): Promise<GenerateContentResponse> => new Promise(() => undefined);

  it('times out after the default per-call timeout, even if the SDK ignores the signal', async () => {
    vi.useFakeTimers();
    const { generator, calls, logger } = setup(hanging);
    const pending = generator.generate(contractRequest());
    await vi.advanceTimersByTimeAsync(GEMINI_DEFAULTS.timeoutMs - 1);
    expect(calls[0]?.config?.abortSignal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const failure = unwrapErr(await pending);
    expect(failure).toEqual({ reason: 'timeout' });
    expect(isTransientFailure(failure.reason)).toBe(true);
    // The SDK is told to cancel, so the socket is released and nothing else is billed later.
    expect(calls[0]?.config?.abortSignal?.aborted).toBe(true);
    expect(logger.lines[0]).toMatchObject({ level: 'warn', fields: { reason: 'timeout' } });
  });

  it('honours an injected timeout', async () => {
    vi.useFakeTimers();
    const { generator } = setup(hanging, { timeoutMs: 100 });
    const pending = generator.generate(contractRequest());
    await vi.advanceTimersByTimeAsync(100);
    expect(unwrapErr(await pending).reason).toBe('timeout');
  });

  it('maps an SDK AbortError after our timeout to timeout (no unhandled rejection)', async () => {
    vi.useFakeTimers();
    const { generator, calls } = setup(
      () =>
        new Promise((_resolve, reject) => {
          calls[0]?.config?.abortSignal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    );
    const pending = generator.generate(contractRequest());
    await vi.advanceTimersByTimeAsync(GEMINI_DEFAULTS.timeoutMs);
    expect(unwrapErr(await pending).reason).toBe('timeout');
  });

  it('cancels the SDK call when the caller aborts (outer deadline) and reports timeout', async () => {
    const { generator, calls } = setup(hanging);
    const controller = new AbortController();
    const pending = generator.generate(contractRequest(), { signal: controller.signal });
    controller.abort();
    expect(unwrapErr(await pending).reason).toBe('timeout');
    expect(calls[0]?.config?.abortSignal?.aborted).toBe(true);
  });

  it('does not call the provider at all when the signal is already aborted', async () => {
    const { generator, calls } = setup();
    const controller = new AbortController();
    controller.abort();
    const failure = unwrapErr(
      await generator.generate(contractRequest(), { signal: controller.signal }),
    );
    expect(failure.reason).toBe('timeout');
    expect(calls).toHaveLength(0);
  });

  it('clears its timer once the call settles (no work left behind per request)', async () => {
    vi.useFakeTimers();
    const { generator } = setup();
    await generator.generate(contractRequest());
    expect(vi.getTimerCount()).toBe(0);
  });
});

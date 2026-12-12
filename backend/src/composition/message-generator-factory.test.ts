import { describe, expect, it, vi } from 'vitest';

// Real SDK enums/errors stay (the Gemini adapter imports them); only the client class is spied so
// no real client (and no network) is ever built.
const { GoogleGenAIMock } = vi.hoisted(() => ({
  GoogleGenAIMock: vi.fn(function (this: { models: unknown }) {
    this.models = { generateContent: vi.fn() };
  }),
}));
vi.mock('@google/genai', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  GoogleGenAI: GoogleGenAIMock,
}));

import { DisabledMessageGenerator } from '../modules/suggestions/adapters/out/llm/disabled-message-generator.js';
import { contractRequest } from '../modules/suggestions/adapters/out/llm/message-generator.contract.js';
import { PROMPT_VERSION } from '../modules/suggestions/adapters/out/llm/prompt-builder.js';
import { ResilientMessageGenerator } from '../modules/suggestions/adapters/out/gemini/resilient-message-generator.js';
import { ConfigError, loadConfig } from '../modules/shared/platform/config.js';
import { createMessageGenerator } from './message-generator-factory.js';

const logger = { warn: vi.fn(), error: vi.fn(), info: vi.fn() };
const replicaId = 'replica-1';
const baseEnv = {
  FIRESTORE_EMULATOR_HOST: 'localhost:8080',
  FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099',
};

describe('LLM_PROVIDER at boot', () => {
  it('fails fast on an unknown provider, naming only the key', () => {
    const attempt = () => loadConfig({ ...baseEnv, LLM_PROVIDER: 'openai' });
    expect(attempt).toThrow(ConfigError);
    expect(attempt).toThrow(/LLM_PROVIDER/);
    expect(attempt).not.toThrow(/openai/);
  });
});

describe('createMessageGenerator', () => {
  it('returns the disabled generator when there is no API key, without building a client', () => {
    const createModels = vi.fn();
    const generator = createMessageGenerator(loadConfig(baseEnv), {
      logger,
      replicaId,
      createModels,
    });
    expect(generator).toBeInstanceOf(DisabledMessageGenerator);
    expect(generator.promptVersion).toBe(PROMPT_VERSION);
    expect(createModels).not.toHaveBeenCalled();
  });

  it('warns once, without key material, that every request will be served from fallback', () => {
    const warn = vi.fn();
    createMessageGenerator(loadConfig(baseEnv), {
      logger: { warn, error: vi.fn(), info: vi.fn() },
      replicaId,
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      'LLM disabled: no GEMINI_API_KEY; every request is served from fallback',
    );
  });

  it('returns the Gemini adapter when a key is set, building the client from that key', () => {
    const createModels = vi.fn(() => ({ generateContent: vi.fn() }));
    const config = loadConfig({ ...baseEnv, GEMINI_API_KEY: 'test-key' });
    const generator = createMessageGenerator(config, { logger, replicaId, createModels });
    expect(generator).toBeInstanceOf(ResilientMessageGenerator);
    expect(generator.promptVersion).toBe(PROMPT_VERSION);
    expect(createModels).toHaveBeenCalledWith('test-key');
  });

  it('wraps Gemini in the resilience policy: an auth-failing provider opens the circuit and logs the state', async () => {
    const info = vi.fn();
    const generateContent = vi.fn(() =>
      Promise.reject(Object.assign(new Error('denied'), { status: 403 })),
    );
    const config = loadConfig({ ...baseEnv, GEMINI_API_KEY: 'test-key' });
    const generator = createMessageGenerator(config, {
      logger: { warn: vi.fn(), error: vi.fn(), info },
      replicaId,
      resilience: { breakerMinimumCalls: 4 },
      createModels: () => ({ generateContent }),
    });
    // resilience override: the circuit opens after 4 failed calls instead of 10.
    for (let i = 0; i < 4; i += 1) await generator.generate(contractRequest());
    expect(info).toHaveBeenCalledWith('metric', {
      metric: 'circuit_state',
      state: 'open',
      replicaId,
    });
    expect(await generator.generate(contractRequest())).toEqual({
      ok: false,
      error: { reason: 'circuit_open' },
    });
  });

  it('rejects a provider the switch does not know (config bypassed)', () => {
    const config = { ...loadConfig(baseEnv), LLM_PROVIDER: 'openai' } as never;
    const attempt = () => createMessageGenerator(config, { logger, replicaId });
    expect(attempt).toThrow(/Unsupported LLM_PROVIDER/);
    expect(attempt).not.toThrow(/openai/);
  });

  it('builds the real client pinned to the public Gemini API, with no SDK retries', () => {
    GoogleGenAIMock.mockClear();
    const config = loadConfig({ ...baseEnv, GEMINI_API_KEY: 'test-key' });
    expect(createMessageGenerator(config, { logger, replicaId })).toBeInstanceOf(
      ResilientMessageGenerator,
    );
    expect(GoogleGenAIMock).toHaveBeenCalledTimes(1);
    const options = (GoogleGenAIMock.mock.calls as unknown[][])[0]?.[0] as Record<string, unknown>;
    // Env vars (GOOGLE_GENAI_USE_VERTEXAI, GOOGLE_GEMINI_BASE_URL, GOOGLE_GENAI_API_VERSION) must
    // not be able to redirect the key to another backend or host.
    expect(options).toMatchObject({
      apiKey: 'test-key',
      vertexai: false,
      httpOptions: { baseUrl: 'https://generativelanguage.googleapis.com', apiVersion: 'v1' },
    });
    // cockatiel owns retries (6.1); SDK retries would multiply with them.
    expect(options.httpOptions).not.toHaveProperty('retryOptions');
  });
});

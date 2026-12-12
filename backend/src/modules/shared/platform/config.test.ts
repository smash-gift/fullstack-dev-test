import os from 'node:os';
import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './config.js';

const EMULATORS = {
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
};

describe('loadConfig', () => {
  it('applies defaults for everything but the emulator hosts (no Gemini key required)', () => {
    const config = loadConfig({ ...EMULATORS, REPLICA_ID: 'replica-a' });

    expect(config).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3001,
      HOST: '0.0.0.0',
      LOG_LEVEL: 'info',
      REPLICA_ID: 'replica-a',
      GEMINI_MODEL: 'gemini-2.5-flash',
      LLM_PROVIDER: 'gemini',
      FIREBASE_PROJECT_ID: 'demo-smash',
    });
    expect(config.GEMINI_API_KEY).toBeUndefined();
  });

  it('defaults the shutdown drain and timeout', () => {
    const config = loadConfig({ ...EMULATORS });

    expect(config.SHUTDOWN_DRAIN_MS).toBe(3000);
    expect(config.SHUTDOWN_TIMEOUT_MS).toBe(5000);
  });

  describe('TRUST_PROXY', () => {
    it('defaults to the loopback and private ranges, never to "trust everyone"', () => {
      expect(loadConfig({ ...EMULATORS }).TRUST_PROXY).toBe('loopback,uniquelocal');
    });

    it('reads a plain integer as a hop count', () => {
      expect(loadConfig({ ...EMULATORS, TRUST_PROXY: '2' }).TRUST_PROXY).toBe(2);
    });

    it('keeps an address list as text and treats blank as absent', () => {
      expect(loadConfig({ ...EMULATORS, TRUST_PROXY: '10.0.0.0/8' }).TRUST_PROXY).toBe(
        '10.0.0.0/8',
      );
      expect(loadConfig({ ...EMULATORS, TRUST_PROXY: ' ' }).TRUST_PROXY).toBe(
        'loopback,uniquelocal',
      );
    });
  });

  describe('REDIS_URL', () => {
    it('defaults to a local Redis', () => {
      expect(loadConfig({ ...EMULATORS }).REDIS_URL).toBe('redis://127.0.0.1:6379');
    });

    it('treats a blank value as absent (docker compose ${REDIS_URL:-})', () => {
      expect(loadConfig({ ...EMULATORS, REDIS_URL: '  ' }).REDIS_URL).toBe(
        'redis://127.0.0.1:6379',
      );
    });

    it.each(['redis://cache:6379', 'rediss://:secret@cache.example.com:6380/1'])(
      'accepts %s',
      (url) => {
        expect(loadConfig({ ...EMULATORS, REDIS_URL: url }).REDIS_URL).toBe(url);
      },
    );

    it.each(['http://cache:6379', 'cache:6379', 'not a url'])(
      'rejects %s and names only the key',
      (url) => {
        const attempt = () => loadConfig({ ...EMULATORS, REDIS_URL: `${url}SECRET-xyz` });
        expect(attempt).toThrow(ConfigError);
        expect(attempt).toThrow(/REDIS_URL/);
        expect(attempt).not.toThrow(/SECRET/);
      },
    );
  });

  it('defaults REPLICA_ID to the hostname', () => {
    expect(loadConfig({ ...EMULATORS }).REPLICA_ID).toBe(os.hostname());
  });

  it('coerces PORT from string and accepts a Gemini key', () => {
    const config = loadConfig({
      ...EMULATORS,
      PORT: '8080',
      GEMINI_API_KEY: 'fake-key',
      NODE_ENV: 'test',
    });

    expect(config.PORT).toBe(8080);
    expect(config.GEMINI_API_KEY).toBe('fake-key');
  });

  it.each(['', '   ', '\t\n'])('treats a blank GEMINI_API_KEY (%j) as absent', (blank) => {
    // docker compose `${GEMINI_API_KEY:-}` and a copied .env.example both yield "".
    expect(loadConfig({ ...EMULATORS, GEMINI_API_KEY: blank }).GEMINI_API_KEY).toBeUndefined();
  });

  it('trims a non-empty GEMINI_API_KEY', () => {
    expect(loadConfig({ ...EMULATORS, GEMINI_API_KEY: '  fake-key \n' }).GEMINI_API_KEY).toBe(
      'fake-key',
    );
  });

  it('fails fast on invalid values, naming the keys but never the values', () => {
    const attempt = () =>
      loadConfig({ PORT: 'not-a-port', NODE_ENV: 'staging', LLM_PROVIDER: 'x' });

    expect(attempt).toThrow(ConfigError);
    expect(attempt).toThrow(/NODE_ENV, PORT, LLM_PROVIDER/);
    expect(attempt).not.toThrow(/not-a-port|staging/);
  });

  it('rejects an out-of-range PORT', () => {
    expect(() => loadConfig({ ...EMULATORS, PORT: '70000' })).toThrow(ConfigError);
  });

  describe('Firebase project and emulator coupling', () => {
    it('fails an empty environment naming the missing keys and pointing to .env.example', () => {
      const attempt = () => loadConfig({});

      expect(attempt).toThrow(ConfigError);
      expect(attempt).toThrow(/FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST/);
      expect(attempt).toThrow(/\.env\.example/);
    });

    const failing = (env: Record<string, string>) => () => loadConfig(env);

    it('accepts a demo- project together with both emulator hosts', () => {
      expect(loadConfig({ ...EMULATORS }).FIREBASE_PROJECT_ID).toBe('demo-smash');
    });

    it('accepts a real project id with no emulator hosts (production-like)', () => {
      const config = loadConfig({ NODE_ENV: 'production', FIREBASE_PROJECT_ID: 'smash-prod-1' });
      expect(config.FIRESTORE_EMULATOR_HOST).toBeUndefined();
    });

    it('rejects a demo- project without emulator hosts: it would go to the network', () => {
      expect(failing({})).toThrow(ConfigError);
      expect(failing({ FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' })).toThrow(
        /FIREBASE_AUTH_EMULATOR_HOST/,
      );
      expect(failing({ FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' })).toThrow(
        /FIRESTORE_EMULATOR_HOST/,
      );
    });

    it('rejects an emulator host with a non-demo project (real data behind an emulator)', () => {
      expect(failing({ ...EMULATORS, FIREBASE_PROJECT_ID: 'smash-prod-1' })).toThrow(
        /FIREBASE_PROJECT_ID/,
      );
    });

    it('rejects any emulator host in production: the Auth emulator accepts unsigned tokens', () => {
      const attempt = failing({ ...EMULATORS, NODE_ENV: 'production' });
      expect(attempt).toThrow(ConfigError);
      expect(attempt).toThrow(/EMULATOR_HOST/);
      expect(
        failing({
          NODE_ENV: 'production',
          FIREBASE_AUTH_EMULATOR_HOST: 'x:1',
          FIREBASE_PROJECT_ID: 'demo-smash',
        }),
      ).toThrow(ConfigError);
    });

    it.each(['', 'Demo-Smash', 'a', 'demo_smash', '-demo-smash', 'demo-smash-', 'x'.repeat(31)])(
      'rejects the malformed project id %j',
      (id) => {
        expect(failing({ ...EMULATORS, FIREBASE_PROJECT_ID: id })).toThrow(/FIREBASE_PROJECT_ID/);
      },
    );

    it('treats blank emulator hosts as absent', () => {
      expect(failing({ FIRESTORE_EMULATOR_HOST: ' ', FIREBASE_AUTH_EMULATOR_HOST: '' })).toThrow(
        ConfigError,
      );
    });

    it('never echoes the host values in the error', () => {
      expect(failing({ ...EMULATORS, NODE_ENV: 'production' })).not.toThrow(/127\.0\.0\.1/);
    });
  });
});

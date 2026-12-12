import { beforeEach, describe, expect, it, vi } from 'vitest';

const initializeApp = vi.fn(() => ({ name: 'app' }));
const initializeAuth = vi.fn(() => ({ name: 'auth' }));
const connectAuthEmulator = vi.fn();
const inMemoryPersistence = { type: 'NONE' };

vi.mock('firebase/app', () => ({ initializeApp }));
vi.mock('firebase/auth', () => ({ initializeAuth, connectAuthEmulator, inMemoryPersistence }));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('NEXT_PUBLIC_FIREBASE_API_KEY', '');
  vi.stubEnv('NEXT_PUBLIC_FIREBASE_PROJECT_ID', '');
  vi.stubEnv('NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL', '');
  vi.stubEnv('NEXT_PUBLIC_ALLOW_AUTH_EMULATOR', '');
});

const load = async () => (await import('./firebase-client')).getFirebaseAuth;

describe('getFirebaseAuth', () => {
  it('keeps no client persistence and is a lazy singleton', async () => {
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL', 'http://localhost:9099');
    const getFirebaseAuth = await load();
    expect(initializeApp).not.toHaveBeenCalled();

    const first = getFirebaseAuth();
    const second = getFirebaseAuth();

    expect(first).toBe(second);
    expect(initializeApp).toHaveBeenCalledOnce();
    expect(initializeAuth).toHaveBeenCalledWith(
      { name: 'app' },
      { persistence: inMemoryPersistence },
    );
  });

  it('uses emulator-friendly defaults and connects to the emulator when its URL is set', async () => {
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL', 'http://localhost:9099');
    const getFirebaseAuth = await load();
    const auth = getFirebaseAuth();
    expect(initializeApp).toHaveBeenCalledWith({
      apiKey: 'fake-api-key-for-emulator',
      projectId: 'demo-smash',
    });
    expect(connectAuthEmulator).toHaveBeenCalledWith(auth, 'http://localhost:9099', {
      disableWarnings: true,
    });
  });

  it('uses configured values and talks to real Firebase when no emulator is set', async () => {
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_API_KEY', 'real-key');
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_PROJECT_ID', 'my-project');
    const getFirebaseAuth = await load();
    getFirebaseAuth();
    expect(initializeApp).toHaveBeenCalledWith({ apiKey: 'real-key', projectId: 'my-project' });
    expect(connectAuthEmulator).not.toHaveBeenCalled();
  });

  it('fails loudly for a demo- project without an emulator URL (it would hit real Firebase and the CSP)', async () => {
    const getFirebaseAuth = await load();
    expect(() => getFirebaseAuth()).toThrow(/NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL/);
    expect(initializeApp).not.toHaveBeenCalled();
  });

  it('refuses an emulator URL in production (fail closed)', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_PROJECT_ID', 'my-project');
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL', 'http://localhost:9099');
    const getFirebaseAuth = await load();
    expect(() => getFirebaseAuth()).toThrow(/production/i);
    expect(initializeApp).not.toHaveBeenCalled();
    expect(connectAuthEmulator).not.toHaveBeenCalled();
  });

  it('connects to the emulator in production only with the explicit opt-in flag', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_ALLOW_AUTH_EMULATOR', 'true');
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL', 'http://127.0.0.1:9099');
    const getFirebaseAuth = await load();
    const auth = getFirebaseAuth();
    expect(connectAuthEmulator).toHaveBeenCalledWith(auth, 'http://127.0.0.1:9099', {
      disableWarnings: true,
    });
  });

  it('does not treat other flag values as opt-in', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_ALLOW_AUTH_EMULATOR', '1');
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL', 'http://127.0.0.1:9099');
    const getFirebaseAuth = await load();
    expect(() => getFirebaseAuth()).toThrow(/production/i);
  });
});

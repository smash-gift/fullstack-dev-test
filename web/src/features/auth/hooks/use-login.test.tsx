import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../../shared/lib/api-client';

const { signInWithEmailAndPassword, signOut, createSession, auth } = vi.hoisted(() => ({
  signInWithEmailAndPassword: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  signOut: vi.fn<(...args: unknown[]) => Promise<void>>(),
  createSession: vi.fn<(idToken: string) => Promise<void>>(),
  auth: { name: 'fake-auth' },
}));

vi.mock('firebase/auth', () => ({ signInWithEmailAndPassword, signOut }));
vi.mock('../firebase-client', () => ({ getFirebaseAuth: () => auth }));
vi.mock('../api', () => ({ createSession }));

const { useLogin } = await import('./use-login');

const credentials = { email: 'demo@acme.test', password: 'secret-123' };

beforeEach(() => {
  vi.resetAllMocks();
  signInWithEmailAndPassword.mockResolvedValue({
    user: { getIdToken: () => Promise.resolve('id-token-1') },
  });
  signOut.mockResolvedValue(undefined);
  createSession.mockResolvedValue(undefined);
});

describe('useLogin', () => {
  it('sends the ID token to the BFF, signs the Firebase client out, then reports success', async () => {
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useLogin({ onSuccess }));

    await act(() => result.current.login(credentials));

    expect(signInWithEmailAndPassword).toHaveBeenCalledWith(auth, 'demo@acme.test', 'secret-123');
    expect(createSession).toHaveBeenCalledWith('id-token-1');
    expect(signOut).toHaveBeenCalledWith(auth);
    expect(onSuccess).toHaveBeenCalledOnce();
    expect(result.current.errorMessage).toBeNull();
    // Stays pending: the form must not re-enable before the refreshed view replaces it.
    expect(result.current.pending).toBe(true);
  });

  it('signs out of Firebase only after the BFF call settled', async () => {
    const { result } = renderHook(() => useLogin({ onSuccess: vi.fn() }));
    await act(() => result.current.login(credentials));
    expect(createSession.mock.invocationCallOrder[0]).toBeLessThan(
      signOut.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('signs out of Firebase when reading the ID token fails', async () => {
    signInWithEmailAndPassword.mockResolvedValue({
      user: { getIdToken: () => Promise.reject(new Error('token')) },
    });
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useLogin({ onSuccess }));
    await act(() => result.current.login(credentials));
    expect(signOut).toHaveBeenCalledWith(auth);
    expect(createSession).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(result.current.pending).toBe(false);
  });

  it('signs the Firebase client out even when the BFF rejects the token', async () => {
    createSession.mockRejectedValue(
      new ApiError({ status: 403, code: 'FORBIDDEN', message: 'tenant mismatch' }),
    );
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useLogin({ onSuccess }));

    await act(() => result.current.login(credentials));

    expect(signOut).toHaveBeenCalledWith(auth);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(result.current.errorMessage).toMatch(/does not belong to this workspace/i);
  });

  it('still succeeds when the Firebase sign-out itself fails (the session is the cookie)', async () => {
    signOut.mockRejectedValue(new Error('storage gone'));
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useLogin({ onSuccess }));

    await act(() => result.current.login(credentials));

    expect(onSuccess).toHaveBeenCalledOnce();
    expect(result.current.errorMessage).toBeNull();
  });

  it('maps a Firebase credential failure to friendly copy and never calls the BFF', async () => {
    signInWithEmailAndPassword.mockRejectedValue(
      Object.assign(new Error('Firebase: Error (auth/invalid-credential).'), {
        code: 'auth/invalid-credential',
      }),
    );
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useLogin({ onSuccess }));

    await act(() => result.current.login(credentials));

    expect(onSuccess).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledWith(auth);
    expect(result.current.invalidCredentials).toBe(true);
    expect(result.current.errorMessage).toMatch(/incorrect email or password/i);
    expect(result.current.errorMessage).not.toMatch(/Firebase/);
    expect(createSession).not.toHaveBeenCalled();
  });

  it('maps RECENT_SIGN_IN_REQUIRED to "sign in again"', async () => {
    createSession.mockRejectedValue(
      new ApiError({ status: 401, code: 'RECENT_SIGN_IN_REQUIRED', message: 'x' }),
    );
    const { result } = renderHook(() => useLogin({ onSuccess: vi.fn() }));

    await act(() => result.current.login(credentials));

    expect(result.current.errorMessage).toMatch(/sign in again/i);
  });

  it('is pending while the attempt runs and ignores a second submit meanwhile', async () => {
    let release: (value: unknown) => void = () => undefined;
    signInWithEmailAndPassword.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const { result } = renderHook(() => useLogin({ onSuccess: vi.fn() }));

    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.login(credentials);
    });
    await waitFor(() => {
      expect(result.current.pending).toBe(true);
    });
    await act(async () => {
      await result.current.login(credentials);
    });
    expect(signInWithEmailAndPassword).toHaveBeenCalledOnce();

    await act(async () => {
      release({ user: { getIdToken: () => Promise.resolve('t') } });
      await first;
    });
    expect(createSession).toHaveBeenCalledOnce();
    expect(result.current.invalidCredentials).toBe(false);
  });

  it('clears a previous error when a new attempt starts', async () => {
    createSession.mockRejectedValueOnce(
      new ApiError({ status: 403, code: 'FORBIDDEN', message: 'x' }),
    );
    const { result } = renderHook(() => useLogin({ onSuccess: vi.fn() }));
    await act(() => result.current.login(credentials));
    expect(result.current.errorMessage).not.toBeNull();

    await act(() => result.current.login(credentials));
    expect(result.current.errorMessage).toBeNull();
  });
});

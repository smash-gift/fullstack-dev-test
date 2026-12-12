import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../shared/lib/api-client';

const { refresh, signInWithEmailAndPassword, signOut, createSession } = vi.hoisted(() => ({
  refresh: vi.fn<() => void>(),
  signInWithEmailAndPassword: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  signOut: vi.fn<(...args: unknown[]) => Promise<void>>(),
  createSession: vi.fn<(idToken: string) => Promise<void>>(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('firebase/auth', () => ({ signInWithEmailAndPassword, signOut }));
vi.mock('./firebase-client', () => ({ getFirebaseAuth: () => ({}) }));
vi.mock('./api', () => ({ createSession }));

const { LoginContainer } = await import('./login-container');

beforeEach(() => {
  vi.resetAllMocks();
  signInWithEmailAndPassword.mockResolvedValue({
    user: { getIdToken: () => Promise.resolve('tok') },
  });
  signOut.mockResolvedValue(undefined);
  createSession.mockResolvedValue(undefined);
});

async function fillAndSubmit() {
  const user = userEvent.setup();
  render(<LoginContainer />);
  await user.type(screen.getByLabelText('Email'), 'demo@acme.test');
  await user.type(screen.getByLabelText('Password'), 'secret-123{Enter}');
}

describe('LoginContainer', () => {
  it('refreshes the router after success and stays pending until the new view arrives', async () => {
    await fillAndSubmit();
    await waitFor(() => {
      expect(refresh).toHaveBeenCalledOnce();
    });
    expect(screen.getByRole('button', { name: 'Sign in' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('status')).toHaveTextContent('Signing in…');
  });

  it('does not refresh after a failure and re-enables the form with an alert', async () => {
    createSession.mockRejectedValue(
      new ApiError({ status: 403, code: 'FORBIDDEN', message: 'SERVER-WORDING' }),
    );
    await fillAndSubmit();
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/does not belong to this workspace/i);
    });
    await act(() => Promise.resolve());
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sign in' })).not.toHaveAttribute('aria-disabled');
    expect(screen.queryByText(/SERVER-WORDING/)).not.toBeInTheDocument();
  });
});

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../shared/lib/api-client';

const { refresh, endSession } = vi.hoisted(() => ({
  refresh: vi.fn<() => void>(),
  endSession: vi.fn<() => Promise<void>>(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('./api', () => ({ endSession }));

const { LogoutContainer } = await import('./logout-container');

beforeEach(() => {
  vi.resetAllMocks();
  endSession.mockResolvedValue(undefined);
});

describe('LogoutContainer', () => {
  it('refreshes after success and stays pending until the login view arrives', async () => {
    render(<LogoutContainer />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => {
      expect(refresh).toHaveBeenCalledOnce();
    });
    expect(screen.getByRole('button', { name: 'Sign out' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('does not refresh after a failure', async () => {
    endSession.mockRejectedValue(
      new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'SERVER-WORDING' }),
    );
    render(<LogoutContainer />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/could not reach/i);
    });
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sign out' })).not.toHaveAttribute('aria-disabled');
  });
});

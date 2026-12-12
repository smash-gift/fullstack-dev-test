import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../../shared/lib/api-client';

const { endSession } = vi.hoisted(() => ({ endSession: vi.fn<() => Promise<void>>() }));
vi.mock('../api', () => ({ endSession }));

const { useLogout } = await import('./use-logout');

beforeEach(() => {
  vi.resetAllMocks();
  endSession.mockResolvedValue(undefined);
});

describe('useLogout', () => {
  it('calls the BFF and reports success', async () => {
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useLogout({ onSuccess }));

    await act(() => result.current.logout());

    expect(endSession).toHaveBeenCalledOnce();
    expect(onSuccess).toHaveBeenCalledOnce();
    // Stays pending until the refreshed view replaces the signed-in shell.
    expect(result.current.pending).toBe(true);
    expect(result.current.errorMessage).toBeNull();
  });

  it('ignores a second click while the first call is in flight', async () => {
    let release: () => void = () => undefined;
    endSession.mockReturnValue(
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    const { result } = renderHook(() => useLogout({ onSuccess: vi.fn() }));

    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.logout();
    });
    await act(async () => {
      await result.current.logout();
    });
    expect(endSession).toHaveBeenCalledOnce();

    await act(async () => {
      release();
      await first;
    });
  });

  it('shows friendly copy, not the server message, when the call fails', async () => {
    endSession.mockRejectedValue(
      new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'SERVER-WORDING' }),
    );
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useLogout({ onSuccess }));

    await act(() => result.current.logout());

    expect(onSuccess).not.toHaveBeenCalled();
    expect(result.current.pending).toBe(false);
    expect(result.current.errorMessage).toMatch(/could not reach/i);
    expect(result.current.errorMessage).not.toContain('SERVER-WORDING');
  });
});

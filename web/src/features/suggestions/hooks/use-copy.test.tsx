import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCopy } from './use-copy';

afterEach(() => {
  vi.useRealTimers();
});

describe('useCopy', () => {
  it('writes to the clipboard, reports copied, then resets', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { result } = renderHook(() => useCopy());

    await act(() => result.current.copy('a', 'hello'));
    expect(writeText).toHaveBeenCalledWith('hello');
    expect(result.current.status).toEqual({ state: 'copied', id: 'a' });

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(result.current.status).toEqual({ state: 'idle' });
  });

  it('reports failure instead of throwing when the clipboard rejects', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    const { result } = renderHook(() => useCopy());
    await act(() => result.current.copy('a', 'x'));
    expect(result.current.status).toEqual({ state: 'failed', id: 'a' });
  });

  it('reports failure when the Clipboard API does not exist', async () => {
    vi.stubGlobal('navigator', {});
    const { result } = renderHook(() => useCopy());
    await act(() => result.current.copy('a', 'x'));
    expect(result.current.status).toEqual({ state: 'failed', id: 'a' });
  });
});

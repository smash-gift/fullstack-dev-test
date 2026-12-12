import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../../shared/lib/api-client';
import type { SuggestionsInput, SuggestionsResult } from '../types';

const { requestSuggestions } = vi.hoisted(() => ({
  requestSuggestions:
    vi.fn<(i: SuggestionsInput, r: boolean, s: AbortSignal) => Promise<SuggestionsResult>>(),
}));
vi.mock('../api', () => ({ requestSuggestions }));

const { useSuggestions } = await import('./use-suggestions');

const input: SuggestionsInput = {
  occasion: { kind: 'birthday' },
  relationship: { kind: 'friend' },
  locale: 'en',
};
const result = (source: SuggestionsResult['source'] = 'llm'): SuggestionsResult => ({
  requestId: 'r1',
  source,
  suggestions: [{ id: 'a', text: 'Happy birthday!' }],
});
const apiError = (code: string) => new ApiError({ status: 400, code, message: 'SERVER-WORDING' });

beforeEach(() => {
  vi.resetAllMocks();
  requestSuggestions.mockResolvedValue(result());
});

describe('useSuggestions', () => {
  it('goes idle -> success and sends regenerate:false on the first ask', async () => {
    const { result: hook } = renderHook(() => useSuggestions({ onSessionLost: vi.fn() }));
    expect(hook.current.status).toBe('idle');
    await act(() => hook.current.submit(input));
    expect(hook.current.status).toBe('success');
    expect(hook.current.result?.source).toBe('llm');
    expect(requestSuggestions).toHaveBeenCalledWith(input, false, expect.any(AbortSignal));
  });

  it('exposes the fallback source', async () => {
    requestSuggestions.mockResolvedValue(result('fallback'));
    const { result: hook } = renderHook(() => useSuggestions({ onSessionLost: vi.fn() }));
    await act(() => hook.current.submit(input));
    expect(hook.current.result?.source).toBe('fallback');
  });

  it('regenerate repeats the same input with regenerate:true and keeps the old list while loading', async () => {
    const { result: hook } = renderHook(() => useSuggestions({ onSessionLost: vi.fn() }));
    await act(() => hook.current.submit(input));
    let release: (r: SuggestionsResult) => void = () => undefined;
    requestSuggestions.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = hook.current.regenerate();
    });
    expect(hook.current.status).toBe('loading');
    expect(hook.current.result).not.toBeNull();
    expect(requestSuggestions).toHaveBeenLastCalledWith(input, true, expect.any(AbortSignal));
    await act(async () => {
      release(result());
      await pending;
    });
    expect(hook.current.status).toBe('success');
  });

  it('regenerate before any submit does nothing', async () => {
    const { result: hook } = renderHook(() => useSuggestions({ onSessionLost: vi.fn() }));
    await act(() => hook.current.regenerate());
    expect(requestSuggestions).not.toHaveBeenCalled();
  });

  it.each([
    ['VALIDATION_ERROR', /check the occasion/i],
    ['QUOTA_EXCEEDED', /try again later/i],
    ['RATE_LIMITED', /try again later/i],
    ['TENANT_INACTIVE', /not active/i],
    ['ORIGIN_MISMATCH', /could not verify/i],
    ['AUTH_UNAVAILABLE', /temporarily unavailable/i],
    ['UPSTREAM_ERROR', /temporarily unavailable/i],
    ['GATEWAY_TIMEOUT', /took too long/i],
    ['TIMEOUT', /took too long/i],
    ['NETWORK_ERROR', /could not reach/i],
    ['INVALID_RESPONSE', /something went wrong/i],
    ['SOMETHING_NEW', /something went wrong/i],
  ])('maps %s to friendly copy, never the server message', async (code, copy) => {
    requestSuggestions.mockRejectedValue(apiError(code));
    const onSessionLost = vi.fn();
    const { result: hook } = renderHook(() => useSuggestions({ onSessionLost }));
    await act(() => hook.current.submit(input));
    expect(hook.current.status).toBe('error');
    expect(hook.current.errorMessage).toMatch(copy);
    expect(hook.current.errorMessage).not.toContain('SERVER-WORDING');
    expect(onSessionLost).not.toHaveBeenCalled();
  });

  it.each(['UNAUTHORIZED', 'FORBIDDEN'] as const)('reports a lost session on %s', async (code) => {
    requestSuggestions.mockRejectedValue(apiError(code));
    const onSessionLost = vi.fn();
    const { result: hook } = renderHook(() => useSuggestions({ onSessionLost }));
    await act(() => hook.current.submit(input));
    expect(onSessionLost).toHaveBeenCalledExactlyOnceWith(code);
  });

  it('ignores a second submit while the first is in flight', async () => {
    let release: (r: SuggestionsResult) => void = () => undefined;
    requestSuggestions.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const { result: hook } = renderHook(() => useSuggestions({ onSessionLost: vi.fn() }));
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = hook.current.submit(input);
    });
    await act(() => hook.current.submit(input));
    expect(requestSuggestions).toHaveBeenCalledOnce();
    await act(async () => {
      release(result());
      await first;
    });
  });

  it('aborts and ignores the answer when unmounted mid-flight', async () => {
    let release: (r: SuggestionsResult) => void = () => undefined;
    let signal: AbortSignal | undefined;
    requestSuggestions.mockImplementation((_i, _r, s) => {
      signal = s;
      return new Promise((resolve) => {
        release = resolve;
      });
    });
    const { result: hook, unmount } = renderHook(() => useSuggestions({ onSessionLost: vi.fn() }));
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = hook.current.submit(input);
    });
    unmount();
    expect(signal?.aborted).toBe(true);
    await act(async () => {
      release(result());
      await pending;
    });
    // No state update after unmount, nothing to assert beyond not throwing; abort is the contract.
  });

  it('drops a late answer and error that belong to an outdated request', async () => {
    // A rejected abort must not surface as an error either.
    requestSuggestions.mockRejectedValue(new DOMException('aborted', 'AbortError'));
    const { result: hook, unmount } = renderHook(() => useSuggestions({ onSessionLost: vi.fn() }));
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = hook.current.submit(input);
    });
    unmount();
    await act(() => pending);
    expect(hook.current.errorMessage).toBeNull();
  });
});

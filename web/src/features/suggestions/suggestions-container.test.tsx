import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../shared/lib/api-client';

const { refresh, requestSuggestions, endSession, markAuthTransition } = vi.hoisted(() => ({
  refresh: vi.fn(),
  requestSuggestions: vi.fn(),
  endSession: vi.fn<() => Promise<void>>(),
  markAuthTransition: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('./api', () => ({ requestSuggestions }));
vi.mock('../auth', () => ({ endSession, markAuthTransition }));

const { SuggestionsContainer } = await import('./suggestions-container');

const ok = { requestId: 'r', source: 'llm', suggestions: [{ id: 'a', text: 'Hello there' }] };

beforeEach(() => {
  vi.resetAllMocks();
  endSession.mockResolvedValue(undefined);
  requestSuggestions.mockResolvedValue(ok);
  vi.stubGlobal('navigator', {
    language: 'en-US',
    clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
  });
});

const ask = () => userEvent.click(screen.getByRole('button', { name: 'Suggest messages' }));

describe('SuggestionsContainer', () => {
  it('submits, shows results, copies and regenerates with regenerate:true', async () => {
    render(<SuggestionsContainer />);
    await ask();
    expect(await screen.findByText('Hello there')).toBeInTheDocument();
    expect(requestSuggestions.mock.calls[0]?.[1]).toBe(false);

    await userEvent.click(screen.getByRole('button', { name: 'Copy suggestion 1' }));
    expect(await screen.findByText('Copied suggestion 1')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Regenerate' }));
    await waitFor(() => {
      expect(requestSuggestions).toHaveBeenCalledTimes(2);
    });
    expect(requestSuggestions.mock.calls[1]?.[1]).toBe(true);
  });

  it('shows friendly copy for a 429 and never the server message', async () => {
    requestSuggestions.mockRejectedValue(
      new ApiError({ status: 429, code: 'QUOTA_EXCEEDED', message: 'SERVER-WORDING' }),
    );
    render(<SuggestionsContainer />);
    await ask();
    expect(await screen.findByRole('alert')).toHaveTextContent(/try again later/i);
    expect(screen.queryByText(/SERVER-WORDING/)).not.toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('refreshes the router on 401 without calling logout', async () => {
    requestSuggestions.mockRejectedValue(
      new ApiError({ status: 401, code: 'UNAUTHORIZED', message: 'x' }),
    );
    render(<SuggestionsContainer />);
    await ask();
    await waitFor(() => {
      expect(refresh).toHaveBeenCalledOnce();
    });
    expect(endSession).not.toHaveBeenCalled();
    expect(markAuthTransition).toHaveBeenCalled();
  });

  it('logs out first and then refreshes on 403', async () => {
    requestSuggestions.mockRejectedValue(
      new ApiError({ status: 403, code: 'FORBIDDEN', message: 'x' }),
    );
    render(<SuggestionsContainer />);
    await ask();
    await waitFor(() => {
      expect(refresh).toHaveBeenCalledOnce();
    });
    expect(endSession.mock.invocationCallOrder[0]).toBeLessThan(
      refresh.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('does not refresh when logout fails on 403; shows a message pointing to Sign out', async () => {
    requestSuggestions.mockRejectedValue(
      new ApiError({ status: 403, code: 'FORBIDDEN', message: 'x' }),
    );
    endSession.mockRejectedValue(new Error('offline'));
    render(<SuggestionsContainer />);
    await ask();
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not sign you out/i);
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Suggest messages' })).toBeEnabled();
  });

  it('ignores a double click on submit', async () => {
    let release: (value: unknown) => void = () => undefined;
    requestSuggestions.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    render(<SuggestionsContainer />);
    await ask();
    await ask();
    expect(requestSuggestions).toHaveBeenCalledOnce();
    await act(async () => {
      release(ok);
      await Promise.resolve();
    });
  });
});

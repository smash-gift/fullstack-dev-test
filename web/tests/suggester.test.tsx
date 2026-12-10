import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/api', () => {
  class ApiError extends Error {
    readonly code: string;

    constructor(code: string, message: string) {
      super(message);
      this.code = code;
      this.name = 'ApiError';
    }
  }

  return { ApiError, requestSuggestions: vi.fn() };
});

import { ApiError, requestSuggestions } from '@/lib/api';
import type { SuggestionsResponse } from '@/lib/types';
import { Suggester } from '../components/Suggester';

const requestSuggestionsMock = vi.mocked(requestSuggestions);

function submit() {
  fireEvent.click(screen.getByRole('button', { name: /gerar sugestões/i }));
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Suggester flow', () => {
  it('shows the loading state and then the suggestions', async () => {
    let resolveRequest!: (value: SuggestionsResponse) => void;
    requestSuggestionsMock.mockImplementation(
      () =>
        new Promise<SuggestionsResponse>((resolve) => {
          resolveRequest = resolve;
        }),
    );

    render(<Suggester />);
    submit();

    expect(screen.getByText(/gerando sugestões/i)).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /gerando/i }).hasAttribute('disabled'),
    ).toBe(true);

    resolveRequest({ suggestions: ['Primeira.', 'Segunda.', 'Terceira.'], fallback: false });

    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(3));
    expect(screen.queryByText(/gerando sugestões/i)).toBeNull();
  });

  it('shows the fallback notice when the API marks the response as fallback', async () => {
    requestSuggestionsMock.mockResolvedValue({
      suggestions: ['Genérica um.', 'Genérica dois.'],
      fallback: true,
    });

    render(<Suggester />);
    submit();

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('genéricas'));
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('shows a clear error message when the request fails', async () => {
    requestSuggestionsMock.mockRejectedValue(
      new ApiError('RATE_LIMITED', 'Muitas requisições. Tente em instantes.'),
    );

    render(<Suggester />);
    submit();

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('Muitas requisições'),
    );
  });

  it('keeps the form usable after an error', async () => {
    requestSuggestionsMock.mockRejectedValueOnce(new ApiError('NETWORK', 'Sem conexão.'));
    requestSuggestionsMock.mockResolvedValueOnce({
      suggestions: ['Voltou.', 'Funcionou.'],
      fallback: false,
    });

    render(<Suggester />);
    submit();

    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());

    submit();

    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));

    expect(requestSuggestionsMock).toHaveBeenCalledTimes(2);
  });
});

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SuggestionsResult } from '../types';
import { SuggestionResults, type SuggestionResultsProps } from './suggestion-results';

const result = (source: SuggestionsResult['source'] = 'llm'): SuggestionsResult => ({
  requestId: 'r',
  source,
  suggestions: [
    { id: 'a', text: 'First message' },
    { id: 'b', text: 'Second message' },
  ],
});

function setup(props: Partial<SuggestionResultsProps> = {}) {
  const all: SuggestionResultsProps = {
    pending: false,
    result: null,
    errorMessage: null,
    copyStatus: { state: 'idle' },
    onCopy: vi.fn(),
    onRegenerate: vi.fn(),
    ...props,
  };
  const view = render(<SuggestionResults {...all} />);
  return { ...all, ...view };
}

describe('SuggestionResults', () => {
  it('renders nothing but an empty heading and live regions before the first request', () => {
    setup();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Regenerate' })).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
    expect(screen.getByRole('heading', { level: 2 })).not.toHaveFocus();
  });

  it('lists suggestions in an ordered list with numbered copy buttons', async () => {
    const { onCopy } = setup({ result: result() });
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('list').tagName).toBe('OL');
    await userEvent.click(screen.getByRole('button', { name: 'Copy suggestion 2' }));
    expect(onCopy).toHaveBeenCalledExactlyOnceWith('b', 'Second message');
  });

  it('moves focus to the results heading when results arrive', () => {
    const { rerender, ...props } = setup();
    rerender(<SuggestionResults {...props} result={result()} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Suggestions' })).toHaveFocus();
  });

  it('announces Copied and a manual-copy hint on failure', () => {
    const { rerender, ...props } = setup({
      result: result(),
      copyStatus: { state: 'copied', id: 'b' },
    });
    expect(screen.getByText('Copied suggestion 2')).toBeInTheDocument();
    rerender(
      <SuggestionResults {...props} result={result()} copyStatus={{ state: 'failed', id: 'a' }} />,
    );
    expect(screen.getByText(/could not copy suggestion 1/i)).toBeInTheDocument();
  });

  it('shows the fallback notice only for the fallback source', () => {
    const { rerender, ...props } = setup({ result: result('fallback') });
    expect(screen.getByText(/pre-written suggestions/i)).toBeInTheDocument();
    for (const source of ['llm', 'cache'] as const) {
      rerender(<SuggestionResults {...props} result={result(source)} />);
      expect(screen.queryByText(/pre-written suggestions/i)).not.toBeInTheDocument();
    }
  });

  it('regenerates on click and ignores it while pending (focus kept)', async () => {
    const { onRegenerate, rerender, ...props } = setup({ result: result() });
    await userEvent.click(screen.getByRole('button', { name: 'Regenerate' }));
    expect(onRegenerate).toHaveBeenCalledOnce();
    rerender(
      <SuggestionResults {...props} onRegenerate={onRegenerate} result={result()} pending />,
    );
    const button = screen.getByRole('button', { name: 'Regenerate' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(button);
    expect(onRegenerate).toHaveBeenCalledOnce();
  });

  it('marks only the results busy so the status and alert regions stay announceable', () => {
    setup({ pending: true, result: result() });
    expect(screen.getByRole('list').closest('[aria-busy="true"]')).not.toBeNull();
    const status = screen.getByText('Generating suggestions…');
    expect(status).toBeInTheDocument();
    expect(status.closest('[aria-busy="true"]')).toBeNull();
    expect(screen.getByRole('alert').closest('[aria-busy="true"]')).toBeNull();
  });

  it('renders the error copy it is given in the alert region', () => {
    setup({ errorMessage: 'Please try again later.' });
    expect(screen.getByRole('alert')).toHaveTextContent('Please try again later.');
  });
});

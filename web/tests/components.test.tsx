import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SuggestionForm } from '../components/SuggestionForm';
import { SuggestionList } from '../components/SuggestionList';

afterEach(cleanup);

describe('SuggestionForm', () => {
  it('submits the default occasion and relationship', () => {
    const onSubmit = vi.fn();
    render(<SuggestionForm isLoading={false} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole('button', { name: /gerar sugestões/i }));

    expect(onSubmit).toHaveBeenCalledWith({ occasion: 'birthday', relationship: 'friend' });
  });

  it('asks for free text before submitting when "Outro" is selected', () => {
    const onSubmit = vi.fn();
    render(<SuggestionForm isLoading={false} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText('Ocasião'), { target: { value: 'other' } });
    fireEvent.click(screen.getByRole('button', { name: /gerar sugestões/i }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('Preencha');
  });

  it('sends the typed occasion when "Outro" is filled in', () => {
    const onSubmit = vi.fn();
    render(<SuggestionForm isLoading={false} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText('Ocasião'), { target: { value: 'other' } });
    fireEvent.change(screen.getByLabelText('Descreva a ocasião'), {
      target: { value: 'formatura' },
    });
    fireEvent.click(screen.getByRole('button', { name: /gerar sugestões/i }));

    expect(onSubmit).toHaveBeenCalledWith({ occasion: 'formatura', relationship: 'friend' });
  });
});

describe('SuggestionList', () => {
  it('lists the messages and warns when they came from the fallback', () => {
    render(<SuggestionList suggestions={['Primeira.', 'Segunda.']} fallback />);

    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('status').textContent).toContain('genéricas');
  });

  it('does not show the fallback warning on a normal response', () => {
    render(<SuggestionList suggestions={['Primeira.', 'Segunda.']} fallback={false} />);

    expect(screen.queryByRole('status')).toBeNull();
  });
});

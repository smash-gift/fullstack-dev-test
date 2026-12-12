import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SuggestionForm } from './suggestion-form';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SuggestionForm', () => {
  it('has a label for every control and submits known kinds without labels', async () => {
    const onSubmit = vi.fn();
    render(<SuggestionForm pending={false} onSubmit={onSubmit} />);
    await userEvent.selectOptions(screen.getByLabelText('Occasion'), 'wedding');
    await userEvent.selectOptions(screen.getByLabelText('Relationship'), 'colleague');
    await userEvent.selectOptions(screen.getByLabelText('Language of the message'), 'es');
    await userEvent.click(screen.getByRole('button', { name: 'Suggest messages' }));
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      occasion: { kind: 'wedding' },
      relationship: { kind: 'colleague' },
      locale: 'es',
    });
  });

  it.each([
    ['pt-BR', 'pt-BR'],
    ['pt-PT', 'pt-BR'],
    ['es-MX', 'es'],
    ['fr-FR', 'en'],
  ])('defaults the language from navigator.language %s to %s', (language, expected) => {
    vi.stubGlobal('navigator', { language });
    render(<SuggestionForm pending={false} onSubmit={vi.fn()} />);
    expect(screen.getByLabelText('Language of the message')).toHaveValue(expected);
  });

  it('reveals a labelled input for Other and sends the normalised label', async () => {
    const onSubmit = vi.fn();
    render(<SuggestionForm pending={false} onSubmit={onSubmit} />);
    expect(screen.queryByLabelText(/describe it/i)).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Occasion'), 'other');
    const input = screen.getByLabelText('Occasion: describe it');
    await userEvent.type(input, "  Mother's   Day ");
    expect(screen.getByText('12/40 characters')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Suggest messages' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ occasion: { kind: 'other', label: "Mother's Day" } }),
    );
  });

  it('blocks submit, shows the error and focuses the input when Other is empty', async () => {
    const onSubmit = vi.fn();
    render(<SuggestionForm pending={false} onSubmit={onSubmit} />);
    await userEvent.selectOptions(screen.getByLabelText('Relationship'), 'other');
    await userEvent.click(screen.getByRole('button', { name: 'Suggest messages' }));
    expect(onSubmit).not.toHaveBeenCalled();
    const input = screen.getByLabelText('Relationship: describe it');
    expect(input).toHaveFocus();
    expect(input).toBeInvalid();
    expect(screen.getByRole('alert')).toHaveTextContent(/1 to 40/);
  });

  it.each(['a<b', 'a{b}', 'a`b', 'say """hi"""', 'tab\there', 'zero\u200bwidth'])(
    'rejects forbidden label %j',
    async (text) => {
      const onSubmit = vi.fn();
      render(<SuggestionForm pending={false} onSubmit={onSubmit} />);
      await userEvent.selectOptions(screen.getByLabelText('Occasion'), 'other');
      const input = screen.getByLabelText('Occasion: describe it');
      // fireEvent-like set: user-event cannot type some of these characters.
      await userEvent.click(input);
      await userEvent.paste(text);
      await userEvent.click(screen.getByRole('button', { name: 'Suggest messages' }));
      expect(onSubmit).not.toHaveBeenCalled();
      expect(input).toBeInvalid();
    },
  );

  it('counts code points after NFKC and rejects more than 40', async () => {
    const onSubmit = vi.fn();
    render(<SuggestionForm pending={false} onSubmit={onSubmit} />);
    await userEvent.selectOptions(screen.getByLabelText('Occasion'), 'other');
    const input = screen.getByLabelText('Occasion: describe it');
    // U+337F expands to 4 characters under NFKC: 11 of them are 44 > 40 but only 11 UTF-16 units.
    await userEvent.click(input);
    await userEvent.paste('㍿'.repeat(11));
    expect(screen.getByText('44/40 characters')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Suggest messages' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/at most 40/);
  });

  it('caps typing at 40 characters', async () => {
    render(<SuggestionForm pending={false} onSubmit={vi.fn()} />);
    await userEvent.selectOptions(screen.getByLabelText('Occasion'), 'other');
    const input = screen.getByLabelText('Occasion: describe it');
    await userEvent.type(input, 'x'.repeat(50));
    expect(input).toHaveValue('x'.repeat(40));
  });

  it('ignores submit while pending but keeps the button focusable', async () => {
    const onSubmit = vi.fn();
    render(<SuggestionForm pending onSubmit={onSubmit} />);
    const button = screen.getByRole('button', { name: 'Suggest messages' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toBeEnabled();
    await userEvent.click(button);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

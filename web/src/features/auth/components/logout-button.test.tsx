import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LogoutButton } from './logout-button';

describe('LogoutButton', () => {
  it('calls onLogout when activated', async () => {
    const onLogout = vi.fn();
    render(<LogoutButton pending={false} errorMessage={null} onLogout={onLogout} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onLogout).toHaveBeenCalledOnce();
  });

  it('while pending stays focusable, is aria-disabled, ignores clicks and announces', async () => {
    const onLogout = vi.fn();
    render(<LogoutButton pending errorMessage={null} onLogout={onLogout} />);
    const button = screen.getByRole('button', { name: 'Sign out' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toBeEnabled();
    button.focus();
    expect(button).toHaveFocus();
    await userEvent.setup().click(button);
    expect(onLogout).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Signing out…');
  });

  it('announces a failure', () => {
    render(<LogoutButton pending={false} errorMessage="Try again." onLogout={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Try again.');
  });
});

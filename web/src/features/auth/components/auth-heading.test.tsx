import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { markAuthTransition } from '../auth-transition';
import { AuthHeading } from './auth-heading';

describe('AuthHeading', () => {
  it('is a programmatically focusable h1 that does not take focus on a normal page load', () => {
    render(<AuthHeading>Sign in</AuthHeading>);
    const heading = screen.getByRole('heading', { level: 1, name: 'Sign in' });
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(heading).not.toHaveFocus();
  });

  it('takes focus once after an auth transition, then stops', () => {
    markAuthTransition();
    const first = render(<AuthHeading>Signed in</AuthHeading>);
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
    first.unmount();

    render(<AuthHeading>Elsewhere</AuthHeading>);
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveFocus();
  });
});

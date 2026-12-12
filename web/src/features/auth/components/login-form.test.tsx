import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LoginForm } from './login-form';

const setup = (props: Partial<Parameters<typeof LoginForm>[0]> = {}) => {
  const onSubmit = vi.fn();
  render(
    <LoginForm
      pending={false}
      errorMessage={null}
      invalidCredentials={false}
      onSubmit={onSubmit}
      {...props}
    />,
  );
  return { onSubmit, user: userEvent.setup() };
};

describe('LoginForm', () => {
  it('exposes labelled fields with the right input semantics', () => {
    setup();
    const email = screen.getByLabelText('Email');
    const password = screen.getByLabelText('Password');
    expect(email).toHaveAttribute('type', 'email');
    expect(email).toHaveAttribute('autocomplete', 'username');
    expect(email).toBeRequired();
    expect(password).toHaveAttribute('type', 'password');
    expect(password).toHaveAttribute('autocomplete', 'current-password');
    expect(password).toBeRequired();
    expect(email.id).not.toBe(password.id);
    expect(screen.getByRole('button', { name: 'Sign in' })).not.toHaveAttribute('aria-disabled');
    expect(screen.getByRole('form', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('tells sighted users that both fields are required', () => {
    setup();
    expect(screen.getByText(/both fields are required/i)).toBeVisible();
  });

  it('submits with the keyboard (Enter in the password field)', async () => {
    const { onSubmit, user } = setup();
    await user.type(screen.getByLabelText('Email'), 'demo@acme.test');
    await user.type(screen.getByLabelText('Password'), 'secret-123{Enter}');
    expect(onSubmit).toHaveBeenCalledWith({ email: 'demo@acme.test', password: 'secret-123' });
  });

  it('does not submit an empty form', async () => {
    const { onSubmit, user } = setup();
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('while pending keeps the button focusable (aria-disabled), announces it and blocks submits', async () => {
    const { onSubmit, user } = setup({ pending: true });
    const button = screen.getByRole('button', { name: 'Sign in' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toBeEnabled();
    button.focus();
    expect(button).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Signing in…');
    expect(screen.getByRole('form', { name: 'Sign in' })).toHaveAttribute('aria-busy', 'true');

    await user.type(screen.getByLabelText('Email'), 'demo@acme.test');
    await user.type(screen.getByLabelText('Password'), 'secret-123{Enter}');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('keeps the status region mounted but empty when idle', () => {
    setup();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('announces the error in an alert and ties it to the fields', () => {
    setup({ errorMessage: 'Incorrect email or password.', invalidCredentials: true });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Incorrect email or password.');
    expect(screen.getByLabelText('Email').getAttribute('aria-describedby')).toBe(alert.id);
    expect(screen.getByLabelText('Email')).toBeInvalid();
    expect(screen.getByLabelText('Password')).toBeInvalid();
  });

  it('does not mark the fields invalid for a non-credential error', () => {
    setup({ errorMessage: 'We could not reach the server.', invalidCredentials: false });
    expect(screen.getByRole('alert')).toHaveTextContent('could not reach');
    expect(screen.getByLabelText('Email')).not.toHaveAttribute('aria-invalid');
  });

  it('keeps an empty alert region when there is no error', () => {
    setup();
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
  });
});

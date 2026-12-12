import { useId, type SubmitEvent } from 'react';

export interface LoginFormProps {
  pending: boolean;
  errorMessage: string | null;
  /** The error means the email/password are wrong (not a network or server problem). */
  invalidCredentials: boolean;
  onSubmit: (credentials: { email: string; password: string }) => void;
}

/** Presentational: props in, events out. Data access lives in the container (hooks/). */
export function LoginForm({ pending, errorMessage, invalidCredentials, onSubmit }: LoginFormProps) {
  const id = useId();
  const emailId = `${id}-email`;
  const passwordId = `${id}-password`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return; // aria-disabled does not stop Enter or a click, so guard here too
    const data = new FormData(event.currentTarget);
    const email = data.get('email');
    const password = data.get('password');
    if (typeof email === 'string' && typeof password === 'string') {
      onSubmit({ email: email.trim(), password });
    }
  }

  const describedBy = errorMessage === null ? undefined : errorId;
  const invalid = invalidCredentials ? true : undefined;

  // The alert and status regions are always mounted: screen readers reliably announce text
  // inserted into an existing live region, but often miss one that appears together with its content.
  return (
    <form className="form" aria-label="Sign in" aria-busy={pending} onSubmit={handleSubmit}>
      <p id={hintId} className="hint">
        Both fields are required.
      </p>
      <div className="field">
        <label htmlFor={emailId}>Email</label>
        <input
          id={emailId}
          name="email"
          type="email"
          // `username` (not `email`) is what password managers key on to pair with the password.
          autoComplete="username"
          required
          aria-invalid={invalid}
          aria-describedby={describedBy}
        />
      </div>
      <div className="field">
        <label htmlFor={passwordId}>Password</label>
        <input
          id={passwordId}
          name="password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={invalid}
          aria-describedby={describedBy}
        />
      </div>
      <div id={errorId} role="alert" className="error">
        {errorMessage}
      </div>
      {/* aria-disabled, not disabled: a disabled button that has focus drops it to <body> mid-submit. */}
      <button type="submit" aria-disabled={pending ? 'true' : undefined}>
        Sign in
      </button>
      <div role="status" className="status">
        {pending ? 'Signing in…' : ''}
      </div>
    </form>
  );
}

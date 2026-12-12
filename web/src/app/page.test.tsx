import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let host: string | null = 'acme.localhost:3000';
let signedIn = false;

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers(host === null ? {} : { host })),
}));
vi.mock('../shared/session/has-session-hint', () => ({
  hasSessionHint: () => Promise.resolve(signedIn),
}));
// The containers need the Next router and Firebase; this test is about the server decision.
vi.mock('../features/auth', () => ({
  AuthHeading: ({ children }: { children: ReactNode }) => <h1>{children}</h1>,
  LoginContainer: () => <form aria-label="Sign in" />,
  LogoutContainer: () => <button type="button">Sign out</button>,
}));
vi.mock('../features/suggestions', () => ({
  SuggestionsContainer: () => <form aria-label="Suggestion request" />,
}));

const { default: HomePage } = await import('./page');

beforeEach(() => {
  host = 'acme.localhost:3000';
  signedIn = false;
});

describe('HomePage', () => {
  it('shows the login for the tenant of the subdomain when there is no session cookie', async () => {
    render(await HomePage());
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in to acme' })).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
    // Signed-out visitors never get the suggestions UI.
    expect(screen.queryByRole('form', { name: 'Suggestion request' })).not.toBeInTheDocument();
  });

  it('falls back to a plain heading without a subdomain', async () => {
    host = 'localhost:3000';
    render(await HomePage());
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
  });

  it('shows the signed-in shell with a single h1 when the session cookie is present', async () => {
    signedIn = true;
    host = 'globex.localhost';
    render(await HomePage());
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('globex');
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Suggestion request' })).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Sign in' })).not.toBeInTheDocument();
  });
});

'use client';

import { useRouter } from 'next/navigation';
import { markAuthTransition } from './auth-transition';
import { LoginForm } from './components/login-form';
import { useLogin } from './hooks/use-login';

/** Container: wires the login hook to the presentational form. */
export function LoginContainer() {
  const router = useRouter();
  const { login, pending, errorMessage, invalidCredentials } = useLogin({
    onSuccess: () => {
      markAuthTransition();
      // Re-render the server components so `page.tsx` sees the new cookie. The hook keeps
      // `pending` set, so the form stays inert until this view is replaced.
      router.refresh();
    },
  });
  return (
    <LoginForm
      pending={pending}
      errorMessage={errorMessage}
      invalidCredentials={invalidCredentials}
      onSubmit={(credentials) => {
        void login(credentials);
      }}
    />
  );
}

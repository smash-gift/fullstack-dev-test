'use client';

import { useRouter } from 'next/navigation';
import { markAuthTransition } from './auth-transition';
import { LogoutButton } from './components/logout-button';
import { useLogout } from './hooks/use-logout';

export function LogoutContainer() {
  const router = useRouter();
  const { logout, pending, errorMessage } = useLogout({
    onSuccess: () => {
      markAuthTransition();
      router.refresh();
    },
  });
  return (
    <LogoutButton
      pending={pending}
      errorMessage={errorMessage}
      onLogout={() => {
        void logout();
      }}
    />
  );
}

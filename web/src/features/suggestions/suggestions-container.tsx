'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { endSession, markAuthTransition } from '../auth';
import { SuggestionForm } from './components/suggestion-form';
import { SuggestionResults } from './components/suggestion-results';
import { useCopy } from './hooks/use-copy';
import { useSuggestions } from './hooks/use-suggestions';

/** Container: wires the hooks to the presentational pieces. */
export function SuggestionsContainer() {
  const router = useRouter();
  const copy = useCopy();
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const { status, result, errorMessage, submit, regenerate } = useSuggestions({
    onSessionLost: (reason) => {
      void (async () => {
        // 401: the BFF already cleared the cookie. 403 (another workspace): the cookie is still
        // set, so sign out first, otherwise the refreshed server view would show this page again.
        if (reason === 'FORBIDDEN') {
          try {
            await endSession();
          } catch {
            // Refreshing now would just show this page again. Keep the user here with a message;
            // the Sign out button stays usable as the way out.
            setSignOutError(
              'We could not sign you out automatically. Use the Sign out button and try again.',
            );
            return;
          }
        }
        markAuthTransition();
        router.refresh();
      })();
    },
  });
  const pending = status === 'loading';
  return (
    <>
      <SuggestionForm
        pending={pending}
        onSubmit={(input) => {
          setSignOutError(null);
          void submit(input);
        }}
      />
      <SuggestionResults
        pending={pending}
        result={result}
        errorMessage={signOutError ?? errorMessage}
        copyStatus={copy.status}
        onCopy={(id, text) => {
          void copy.copy(id, text);
        }}
        onRegenerate={() => {
          void regenerate();
        }}
      />
    </>
  );
}

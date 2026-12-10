'use client';

import { SuggestionForm } from '@/components/SuggestionForm';
import { SuggestionList } from '@/components/SuggestionList';
import { useSuggestions } from '@/hooks/useSuggestions';

export function Suggester() {
  const { state, submit } = useSuggestions();

  return (
    <div className="stack">
      <SuggestionForm isLoading={state.status === 'loading'} onSubmit={submit} />

      <div aria-live="polite" aria-atomic="true">
        {state.status === 'loading' ? (
          <p className="status">
            <span className="spinner" aria-hidden="true" />
            Gerando sugestões...
          </p>
        ) : null}

        {state.status === 'error' ? (
          <p className="status status-error" role="alert">
            {state.message}
          </p>
        ) : null}

        {state.status === 'success' ? (
          <p className="visually-hidden">
            {state.suggestions.length} sugestões prontas.
          </p>
        ) : null}
      </div>

      {state.status === 'success' ? (
        <SuggestionList suggestions={state.suggestions} fallback={state.fallback} />
      ) : null}
    </div>
  );
}

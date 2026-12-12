import { useEffect, useRef } from 'react';
import type { SuggestionsResult } from '../types';
import type { CopyStatus } from '../types';
import { FallbackNotice } from './fallback-notice';
import { SuggestionList } from './suggestion-list';

export interface SuggestionResultsProps {
  pending: boolean;
  result: SuggestionsResult | null;
  errorMessage: string | null;
  copyStatus: CopyStatus;
  onCopy: (id: string, text: string) => void;
  onRegenerate: () => void;
}

/** Everything that appears after submitting: status, error, notice, list, Regenerate. */
export function SuggestionResults({
  pending,
  result,
  errorMessage,
  copyStatus,
  onCopy,
  onRegenerate,
}: SuggestionResultsProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Results only exist after a user action, so moving focus here never steals it on page load.
  // Keyed on the result object: the old list kept during a regenerate does not retrigger it.
  useEffect(() => {
    if (result !== null && !pending) headingRef.current?.focus();
  }, [result, pending]);

  return (
    <section aria-labelledby="suggestions-heading">
      <h2
        id="suggestions-heading"
        ref={headingRef}
        tabIndex={-1}
        className={result === null ? 'visually-hidden' : undefined}
      >
        Suggestions
      </h2>
      <div role="status" className="status">
        {pending ? 'Generating suggestions…' : ''}
      </div>
      <div role="alert" className="error">
        {errorMessage}
      </div>
      {result !== null && (
        // aria-busy here, not on the section: a busy subtree is skipped by screen readers, and the
        // status/alert regions above must stay announceable while loading.
        <div aria-busy={pending}>
          {result.source === 'fallback' && <FallbackNotice />}
          <SuggestionList
            suggestions={result.suggestions}
            copyStatus={copyStatus}
            onCopy={onCopy}
          />
          <button
            type="button"
            aria-disabled={pending ? 'true' : undefined}
            onClick={() => {
              if (!pending) onRegenerate();
            }}
          >
            Regenerate
          </button>
        </div>
      )}
    </section>
  );
}

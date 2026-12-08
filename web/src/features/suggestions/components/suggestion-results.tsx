import { LoaderCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { errorMessage, resultsTitle } from "../model/presenters";
import type { SuggestionState } from "../model/state";
import { MessageCard } from "./message-card";

interface SuggestionResultsProps {
  state: SuggestionState;
  onRegenerate: () => void;
}

export function SuggestionResults({ state, onRegenerate }: SuggestionResultsProps) {
  const hasMessages = state.status === "success" || state.status === "fallback";
  const error = state.status === "error" ? errorMessage(state.error) : null;

  return (
    <>
      {/* Always mounted, so screen readers pick up every change. */}
      <p role="status" aria-live="polite" className="sr-only">
        {state.status === "loading" ? "Getting suggestions…" : null}
        {hasMessages ? `${resultsTitle(state)}: ${state.suggestions.length} messages` : null}
      </p>

      {state.status === "loading" ? <LoadingSkeleton /> : null}

      {hasMessages ? (
        <section aria-labelledby="results-title" className="flex flex-col gap-4">
          <h2 id="results-title" className="text-xl font-semibold tracking-tight">
            {resultsTitle(state)}
          </h2>
          <ul className="flex flex-col gap-3">
            {state.suggestions.map((message, index) => (
              <li key={`${index}-${message}`}>
                <MessageCard message={message} />
              </li>
            ))}
          </ul>
          <Button type="button" variant="secondary" className="h-11" onClick={onRegenerate}>
            <RefreshCw aria-hidden="true" />
            Generate new ones
          </Button>
        </section>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-md border border-destructive p-4 text-destructive">
          {error}
        </p>
      ) : null}
    </>
  );
}

function LoadingSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3">
      <LoaderCircle className="size-6 animate-spin self-center text-muted-foreground motion-reduce:animate-none" />
      {[0, 1, 2].map((row) => (
        <div
          key={row}
          className="h-24 animate-pulse rounded-xl bg-muted motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}

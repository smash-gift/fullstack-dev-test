"use client";

import { AlertCircle, Check, Copy, Info, RotateCw } from "lucide-react";
import { useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { SuggestionsState } from "@/hooks/use-suggestions";

interface SuggestionResultsProps {
  state: SuggestionsState;
  onRetry: () => void;
}

export function SuggestionResults({ state, onRetry }: SuggestionResultsProps) {
  return (
    <section aria-live="polite" aria-busy={state.status === "loading"} className="flex flex-col gap-3">
      {state.status === "loading" && <LoadingSkeleton />}

      {state.status === "error" && (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertTitle>Couldn&apos;t get suggestions</AlertTitle>
          <AlertDescription>
            <p>{state.error.message}</p>
            {state.error.code !== "INVALID_INPUT" && (
              <Button variant="outline" size="sm" onClick={onRetry} className="mt-2">
                <RotateCw aria-hidden />
                Try again
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      {state.status === "success" && (
        <>
          <h2 className="text-sm font-medium text-muted-foreground">
            Suggestions for {state.request.occasion} · {state.request.relationship}
          </h2>

          {state.data.source === "fallback" && (
            <Alert>
              <Info aria-hidden />
              <AlertTitle>Showing standard messages</AlertTitle>
              <AlertDescription>
                Our AI writer is unavailable right now, so here are some ready-made messages. Try again later for
                personalized ones.
              </AlertDescription>
            </Alert>
          )}

          <ul className="flex flex-col gap-3">
            {state.data.suggestions.map((suggestion) => (
              <li key={suggestion}>
                <SuggestionCard text={suggestion} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function SuggestionCard({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Card size="sm">
      <CardContent className="flex items-start justify-between gap-3">
        <p className="text-base leading-relaxed">{text}</p>
        <Button variant="ghost" size="icon-sm" onClick={copy} aria-label={copied ? "Copied" : "Copy message"}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        </Button>
      </CardContent>
    </Card>
  );
}

function LoadingSkeleton() {
  return (
    <div className="flex flex-col gap-3" role="status">
      <span className="sr-only">Generating suggestions...</span>
      {[0, 1, 2].map((key) => (
        <Skeleton key={key} className="h-16 w-full rounded-xl" />
      ))}
    </div>
  );
}

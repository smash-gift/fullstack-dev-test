import { InfoIcon } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function SuggestionResultsLoading() {
  return (
    <output className="flex flex-col gap-3" aria-label="Loading suggestions">
      {[0, 1, 2].map((index) => (
        <Skeleton key={index} className="h-16 w-full" />
      ))}
    </output>
  );
}

type SuggestionResultsProps = {
  suggestions: string[];
  source: "llm" | "fallback";
};

export function SuggestionResults({ suggestions, source }: SuggestionResultsProps) {
  return (
    <section aria-label="Suggestions" className="flex flex-col gap-3">
      {source === "fallback" && (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          Our AI writer is unavailable right now, so here are some of our favorite standard
          messages.
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {suggestions.map((suggestion) => (
          <li key={suggestion}>
            <Card size="sm">
              <CardContent>
                <p className="text-base leading-relaxed">{suggestion}</p>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}

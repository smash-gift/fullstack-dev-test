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

export function SuggestionResults({ suggestions }: { suggestions: string[] }) {
  return (
    <section aria-label="Suggestions" className="flex flex-col gap-3">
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

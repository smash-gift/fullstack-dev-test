import { CircleAlertIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ApiError } from "@/lib/api-client";
import { GENERIC_ERROR_MESSAGE } from "@/lib/api-errors";

const TITLES: Record<string, string> = {
  INVALID_INPUT: "Please check your input",
  RATE_LIMITED: "Too many requests",
};

/** Explains a failed request in plain words; technical details never reach this component. */
export function SuggestionError({ error }: { error: Error }) {
  const code = error instanceof ApiError ? error.code : undefined;
  const message = error instanceof ApiError ? error.message : GENERIC_ERROR_MESSAGE;

  return (
    <Alert variant="destructive">
      <CircleAlertIcon aria-hidden />
      <AlertTitle>{(code ? TITLES[code] : undefined) ?? "We couldn't get suggestions"}</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

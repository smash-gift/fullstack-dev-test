import { CircleAlertIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ApiError } from "@/lib/api-client";
import { GENERIC_ERROR_MESSAGE } from "@/lib/api-errors";

/** Explains a failed request in plain words; technical details never reach this component. */
export function SuggestionError({ error }: { error: Error }) {
  const isInputProblem = error instanceof ApiError && error.code === "INVALID_INPUT";
  const message = error instanceof ApiError ? error.message : GENERIC_ERROR_MESSAGE;

  return (
    <Alert variant="destructive">
      <CircleAlertIcon aria-hidden />
      <AlertTitle>
        {isInputProblem ? "Please check your input" : "We couldn't get suggestions"}
      </AlertTitle>
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

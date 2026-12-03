"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { LABEL_MAX } from "@/lib/suggestions/contract";
import { OTHER } from "@/lib/suggestions/options";
import { cn } from "@/lib/utils";

export interface ChoiceValue {
  choice: string | null;
  other: string;
}

interface ChoiceFieldProps {
  legend: string;
  name: string;
  options: readonly string[];
  value: ChoiceValue;
  onChange: (value: ChoiceValue) => void;
  otherPlaceholder: string;
  error?: string;
  disabled?: boolean;
}

export function ChoiceField({
  legend,
  name,
  options,
  value,
  onChange,
  otherPlaceholder,
  error,
  disabled,
}: ChoiceFieldProps) {
  const errorId = useId();
  const otherId = useId();
  const isOther = value.choice === OTHER;

  return (
    <fieldset className="flex flex-col gap-3" aria-describedby={error ? errorId : undefined} disabled={disabled}>
      <legend className="mb-3 text-sm font-medium">{legend}</legend>

      <div className="flex flex-wrap gap-2">
        {[...options, OTHER].map((option) => (
          <label
            key={option}
            className={cn(
              "cursor-pointer rounded-full border px-3.5 py-1.5 text-sm transition-colors select-none",
              "has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
              "has-disabled:cursor-not-allowed has-disabled:opacity-50",
              value.choice === option
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background hover:bg-muted",
            )}
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={value.choice === option}
              onChange={() => onChange({ ...value, choice: option })}
              className="sr-only"
            />
            {option === OTHER ? "Other" : option}
          </label>
        ))}
      </div>

      {isOther && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={otherId} className="sr-only">
            {`Other ${legend.toLowerCase()}`}
          </label>
          <Input
            id={otherId}
            value={value.other}
            maxLength={LABEL_MAX}
            placeholder={otherPlaceholder}
            onChange={(event) => onChange({ ...value, other: event.target.value })}
            aria-invalid={Boolean(error)}
            autoFocus
          />
        </div>
      )}

      {error && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}

"use client";

import { SparklesIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const PILL =
  "rounded-md px-3.5 aria-[pressed=false]:hover:border-primary aria-[pressed=false]:hover:bg-accent aria-[pressed=false]:hover:text-primary";

type ChoiceFieldProps = {
  id: string;
  label: string;
  placeholder: string;
  presets: readonly string[];
  value: string;
  onChange: (value: string) => void;
  /** Shown under the "Other" text field, for example a privacy note. */
  otherHint?: string;
  /** Step number shown before the label. */
  step?: number;
};

/** Pills for common values plus "Other", which reveals a text field for anything else. */
export function ChoiceField({
  id,
  label,
  placeholder,
  presets,
  value,
  onChange,
  otherHint,
  step,
}: ChoiceFieldProps) {
  const [isOther, setIsOther] = useState(false);
  const otherInput = useRef<HTMLInputElement>(null);

  // Move focus to the text field when the person asks to type their own value.
  useEffect(() => {
    if (isOther) otherInput.current?.focus();
  }, [isOther]);

  function pickPreset(preset: string) {
    setIsOther(false);
    onChange(preset);
  }

  function pickOther() {
    setIsOther(true);
    onChange("");
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 font-heading text-sm font-medium">
        {step !== undefined && <StepNumber value={step} />}
        {label}
      </legend>
      <div className="flex flex-wrap gap-2">
        {presets.map((preset) => {
          const selected = !isOther && value === preset;
          return (
            <Button
              key={preset}
              type="button"
              size="sm"
              variant={selected ? "default" : "outline"}
              aria-pressed={selected}
              onClick={() => pickPreset(preset)}
              className={PILL}
            >
              {preset}
            </Button>
          );
        })}
        <Button
          type="button"
          size="sm"
          variant={isOther ? "default" : "outline"}
          aria-pressed={isOther}
          aria-controls={`${id}-other`}
          onClick={pickOther}
          className={PILL}
        >
          Other
        </Button>
      </div>
      {isOther && (
        <Input
          id={`${id}-other`}
          aria-label={`Other ${label.toLowerCase()}`}
          aria-describedby={otherHint ? `${id}-other-hint` : undefined}
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          maxLength={40}
          ref={otherInput}
          className="h-10 animate-in rounded-md bg-white px-4 duration-200 fade-in slide-in-from-top-1"
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {isOther && otherHint && (
        <p
          id={`${id}-other-hint`}
          className="flex items-start gap-1.5 px-4 text-xs text-muted-foreground"
        >
          <SparklesIcon
            aria-hidden
            className="mt-px size-3.5 shrink-0 text-[var(--brand-purple)]"
          />
          {otherHint}
        </p>
      )}
    </fieldset>
  );
}

/** A step's number in the editorial serif, before a field's label. */
export function StepNumber({ value }: { value: number }) {
  return (
    <span
      aria-hidden
      className="mr-2 font-editorial text-base font-normal text-muted-foreground italic"
    >
      {value}.
    </span>
  );
}

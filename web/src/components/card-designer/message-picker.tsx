import { cn } from "cn";
import { InfoIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { StepNumber } from "@/components/choice-field";
import { Button } from "@/components/ui/button";
import type { Suggestion } from "@/lib/suggestions";

/** Index of the "Write my own message" option, after the suggestions. */
export const CUSTOM = -1;
const MAX_MESSAGE_LENGTH = 200;

type MessagePickerProps = {
  suggestions: Suggestion[];
  isFallback: boolean;
  selected: number;
  onSelect: (index: number) => void;
  customMessage: string;
  onCustomMessageChange: (value: string) => void;
  onShowDifferent: () => void;
};

const OPTION =
  "flex cursor-pointer items-center gap-3 rounded-md border px-3.5 py-3 text-sm leading-snug transition-colors";

function optionClass(isSelected: boolean) {
  return cn(
    OPTION,
    isSelected
      ? "border-primary bg-card shadow-[inset_3px_0_0_var(--primary)]"
      : "border-border bg-card/60 hover:border-foreground/30 hover:bg-card",
  );
}

/** The suggested messages, plus writing one's own, and a way to ask for different ones. */
export function MessagePicker({
  suggestions,
  isFallback,
  selected,
  onSelect,
  customMessage,
  onCustomMessageChange,
  onShowDifferent,
}: MessagePickerProps) {
  const customInput = useRef<HTMLTextAreaElement>(null);

  // Move focus to the text area when the person chooses to write their own message.
  useEffect(() => {
    if (selected === CUSTOM) customInput.current?.focus();
  }, [selected]);

  return (
    <fieldset className="flex w-full flex-col gap-2">
      <legend className="mb-2 font-heading text-sm font-medium">
        <StepNumber value={4} />
        Pick a message
      </legend>
      {isFallback && (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          Our AI writer is unavailable right now, so here are some of our favorite standard
          messages.
        </p>
      )}
      {suggestions.map((suggestion, index) => (
        <label key={suggestion.id} className={optionClass(selected === index)}>
          <input
            type="radio"
            name="message"
            className="size-3.5 shrink-0 accent-primary"
            checked={selected === index}
            onChange={() => onSelect(index)}
          />
          <span>{suggestion.text}</span>
        </label>
      ))}
      <label className={optionClass(selected === CUSTOM)}>
        <input
          type="radio"
          name="message"
          className="size-3.5 shrink-0 accent-primary"
          checked={selected === CUSTOM}
          onChange={() => onSelect(CUSTOM)}
        />
        <span>Write my own message</span>
      </label>
      {selected === CUSTOM && (
        <textarea
          ref={customInput}
          aria-label="Your message"
          value={customMessage}
          maxLength={MAX_MESSAGE_LENGTH}
          rows={3}
          placeholder="Write your message"
          className="w-full animate-in resize-none rounded-md border border-input bg-white px-3 py-2 text-sm leading-snug duration-200 outline-none fade-in slide-in-from-top-1 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          onChange={(event) => onCustomMessageChange(event.target.value)}
        />
      )}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="mt-1 self-start"
        onClick={onShowDifferent}
      >
        <RefreshCwIcon aria-hidden />
        Show me different ones
      </Button>
    </fieldset>
  );
}

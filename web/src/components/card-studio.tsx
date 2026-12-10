"use client";

import { cn } from "cn";
import { InfoIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { ChoiceField } from "@/components/choice-field";
import { GreetingCard } from "@/components/greeting-card";
import { SuggestionError } from "@/components/suggestion-error";
import { Button } from "@/components/ui/button";
import { useSuggestions } from "@/hooks/use-suggestions";
import { themeForOccasion, type CardStyle } from "@/lib/card-themes";
import { OCCASION_PRESETS, RELATIONSHIP_PRESETS } from "@/lib/suggestions";

/** Index of the "Write my own message" option, after the three suggestions. */
const CUSTOM = -1;
const MAX_MESSAGE_LENGTH = 200;

export function CardStudio() {
  const [occasion, setOccasion] = useState("");
  const [relationship, setRelationship] = useState("");
  const [style, setStyle] = useState<CardStyle>("modern");
  const [flipped, setFlipped] = useState(false);
  // The choice belongs to one set of suggestions: new suggestions start again at the first one.
  const [choice, setChoice] = useState<{ for: unknown; index: number }>({ for: null, index: 0 });
  const [customMessage, setCustomMessage] = useState("");
  const customInput = useRef<HTMLTextAreaElement>(null);
  const { query, submit, showDifferent } = useSuggestions();

  const theme = themeForOccasion(occasion);
  const suggestions = query.data?.suggestions ?? [];
  const selected = choice.for === query.data ? choice.index : 0;
  const isComplete = occasion.trim() !== "" && relationship.trim() !== "";

  // Move focus to the text area when the person chooses to write their own message.
  useEffect(() => {
    if (selected === CUSTOM) customInput.current?.focus();
  }, [selected]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isComplete) return;
    setFlipped(true); // turn the card while the message is being written
    submit({ occasion: occasion.trim(), relationship: relationship.trim() });
  }

  function choose(index: number) {
    setChoice({ for: query.data, index });
    setFlipped(true);
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start">
      <section className="flex flex-col gap-8">
        <form className="flex flex-col gap-6" onSubmit={handleSubmit}>
          <ChoiceField
            id="occasion"
            label="Occasion"
            placeholder="Type the occasion"
            presets={OCCASION_PRESETS}
            value={occasion}
            onChange={(value) => {
              setOccasion(value);
              setFlipped(false);
            }}
          />
          <ChoiceField
            id="relationship"
            label="Relationship"
            placeholder="Type the relationship"
            presets={RELATIONSHIP_PRESETS}
            value={relationship}
            onChange={(value) => {
              setRelationship(value);
              setFlipped(false);
            }}
          />
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 font-heading text-sm font-medium">Card style</legend>
            <div className="flex gap-2">
              {(["modern", "classic"] as const).map((option) => (
                <Button
                  key={option}
                  type="button"
                  size="sm"
                  variant={style === option ? "default" : "outline"}
                  aria-pressed={style === option}
                  onClick={() => {
                    setStyle(option);
                    setFlipped(false);
                  }}
                  className="rounded-full px-3.5 capitalize aria-[pressed=false]:hover:border-primary aria-[pressed=false]:hover:bg-accent aria-[pressed=false]:hover:text-primary"
                >
                  {option}
                </Button>
              ))}
            </div>
          </fieldset>
          <Button
            type="submit"
            size="lg"
            disabled={!isComplete || query.isFetching}
            className="h-11 rounded-full bg-[linear-gradient(135deg,var(--brand-ink)_0%,var(--primary)_100%)] shadow-[0_10px_30px_-12px_var(--primary)] hover:opacity-95"
          >
            {query.isFetching ? "Suggesting messages…" : "Suggest messages for my card"}
          </Button>
        </form>

        {!query.isFetching && query.error && <SuggestionError error={query.error} />}
      </section>

      <section
        className="flex flex-col items-center gap-6 lg:sticky lg:top-10"
        aria-label="Card preview"
      >
        {!query.isFetching && suggestions.length > 0 && (
          <fieldset className="flex w-full max-w-md flex-col gap-1.5">
            <legend className="mb-2 font-heading text-sm font-medium">Choose one</legend>
            {query.data?.source === "fallback" && (
              <p className="flex items-start gap-2 text-sm text-muted-foreground">
                <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
                Our AI writer is unavailable right now, so here are some of our favorite standard
                messages.
              </p>
            )}
            {suggestions.map((suggestion, index) => (
              <label
                key={suggestion.id}
                className={cn(
                  "flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-[13px] leading-snug transition-colors",
                  selected === index
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-foreground/30 hover:bg-muted/50",
                )}
              >
                <input
                  type="radio"
                  name="message"
                  className="size-3.5 shrink-0 accent-primary"
                  checked={selected === index}
                  onChange={() => choose(index)}
                />
                <span>{suggestion.text}</span>
              </label>
            ))}
            <label
              className={cn(
                "flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-[13px] leading-snug transition-colors",
                selected === CUSTOM
                  ? "border-primary bg-primary/5"
                  : "border-border hover:border-foreground/30 hover:bg-muted/50",
              )}
            >
              <input
                type="radio"
                name="message"
                className="size-3.5 shrink-0 accent-primary"
                checked={selected === CUSTOM}
                onChange={() => choose(CUSTOM)}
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
                className="w-full animate-in resize-none rounded-lg border border-input bg-white px-3 py-2 text-[13px] leading-snug duration-200 outline-none fade-in slide-in-from-top-1 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                onChange={(event) => {
                  setCustomMessage(event.target.value);
                  setFlipped(true);
                }}
              />
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="mt-1 self-start rounded-full"
              onClick={showDifferent}
            >
              <RefreshCwIcon aria-hidden />
              Show me different ones
            </Button>
          </fieldset>
        )}
        <GreetingCard
          theme={theme}
          style={style}
          relationship={relationship}
          message={
            selected === CUSTOM
              ? customMessage.trim() || null
              : (suggestions[selected]?.text ?? null)
          }
          isWriting={query.isFetching}
          flipped={flipped}
          onFlip={() => setFlipped((value) => !value)}
        />
      </section>
    </div>
  );
}

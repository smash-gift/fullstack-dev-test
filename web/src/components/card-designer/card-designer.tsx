"use client";

import { useState, type FormEvent } from "react";

import { ChoiceField } from "@/components/choice-field";
import { SuggestionError } from "@/components/suggestion-error";
import { Button } from "@/components/ui/button";
import { useSuggestions } from "@/hooks/use-suggestions";
import { EMPTY_PERSONALIZATION } from "@/lib/card-fonts";
import { designForOccasion } from "@/lib/occasion-designs";
import { OCCASION_PRESETS, RELATIONSHIP_PRESETS } from "@/lib/suggestions";

import { CUSTOM, MessagePicker } from "./message-picker";
import { OccasionCard } from "./occasion-card";
import { PersonalizeFields } from "./personalize-fields";

const OTHER_HINT =
  "What you type here is shared with our AI writer to craft your messages, so please leave out names and personal details.";

/**
 * The card designer: pick the occasion and relationship, optionally the names, then choose a
 * suggested message (or write one) and see it on a card designed for the occasion.
 */
export function CardDesigner() {
  const [occasion, setOccasion] = useState("");
  const [relationship, setRelationship] = useState("");
  const [personalization, setPersonalization] = useState(EMPTY_PERSONALIZATION);
  // The choice belongs to one set of suggestions: new suggestions start again at the first one.
  const [choice, setChoice] = useState<{ for: unknown; index: number }>({ for: null, index: 0 });
  const [customMessage, setCustomMessage] = useState("");
  // Front first, to show the design; the back, with the message, once there is one to read.
  const [flipped, setFlipped] = useState(false);
  const { query, submit, showDifferent, request } = useSuggestions({
    occasion: occasion.trim(),
    relationship: relationship.trim(),
  });

  const design = designForOccasion(occasion);
  // Suggestions belong to the pair they were asked for: once the person picks another occasion or
  // relationship, they are hidden, so a Christmas message never lands on a birthday card.
  const isCurrent = request !== null;
  const isFetching = isCurrent && query.isFetching;
  const suggestions = (isCurrent && query.data?.suggestions) || [];
  const selected = choice.for === query.data ? choice.index : 0;
  const isComplete = occasion.trim() !== "" && relationship.trim() !== "";
  const message = !isCurrent
    ? null
    : selected === CUSTOM
      ? customMessage.trim() || null
      : (suggestions[selected]?.text ?? null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isComplete) return;
    // Only the occasion and relationship leave the browser; the names never do.
    submit({ occasion: occasion.trim(), relationship: relationship.trim() });
    setFlipped(true);
  }

  // On small screens the card comes right after the form, so the person sees it while choosing
  // a message; on large screens it stays in its own column, next to both.
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-start lg:gap-x-14">
      <section className="flex flex-col gap-8 lg:col-start-1" aria-label="Card details">
        <form className="flex flex-col gap-8" onSubmit={handleSubmit}>
          <ChoiceField
            id="occasion"
            step={1}
            label="Occasion"
            placeholder="Type the occasion"
            presets={OCCASION_PRESETS}
            value={occasion}
            onChange={(value) => {
              setOccasion(value);
              setFlipped(false);
            }}
            otherHint={OTHER_HINT}
          />
          <ChoiceField
            id="relationship"
            step={2}
            label="Relationship"
            placeholder="Type the relationship"
            presets={RELATIONSHIP_PRESETS}
            value={relationship}
            onChange={setRelationship}
            otherHint={OTHER_HINT}
          />
          <PersonalizeFields value={personalization} onChange={setPersonalization} />
          <Button
            type="submit"
            size="lg"
            disabled={!isComplete || query.isFetching}
            className="h-11 rounded-md text-[0.95rem] hover:bg-primary/90"
          >
            {query.isFetching ? "Suggesting messages…" : "Suggest messages for my card"}
          </Button>
        </form>

        {isCurrent && !query.isFetching && query.error && <SuggestionError error={query.error} />}
      </section>

      <section
        className="flex flex-col items-center gap-4 rounded-xl bg-[var(--desk)] px-6 py-10 sm:px-10 lg:sticky lg:top-8 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:py-14"
        aria-label="Card preview"
      >
        <OccasionCard
          design={design}
          relationship={relationship}
          message={message}
          isWriting={isFetching}
          personalization={personalization}
          flipped={flipped}
          onFlip={() => setFlipped((value) => !value)}
        />
      </section>

      {!isFetching && suggestions.length > 0 && (
        <section className="lg:col-start-1" aria-label="Messages">
          <MessagePicker
            suggestions={suggestions}
            isFallback={query.data?.source === "fallback"}
            selected={selected}
            onSelect={(index) => {
              setChoice({ for: query.data, index });
              setFlipped(true);
            }}
            customMessage={customMessage}
            onCustomMessageChange={setCustomMessage}
            onShowDifferent={() => {
              showDifferent();
              setFlipped(true);
            }}
          />
        </section>
      )}
    </div>
  );
}

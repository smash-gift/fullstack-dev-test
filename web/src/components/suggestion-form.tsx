"use client";

import { useState, type FormEvent } from "react";

import { PresetField } from "@/components/preset-field";
import { Button } from "@/components/ui/button";
import { OCCASION_PRESETS, RELATIONSHIP_PRESETS, type SuggestionsRequest } from "@/lib/suggestions";

type SuggestionFormProps = {
  isLoading: boolean;
  onSubmit: (request: SuggestionsRequest) => void;
};

export function SuggestionForm({ isLoading, onSubmit }: SuggestionFormProps) {
  const [occasion, setOccasion] = useState("");
  const [relationship, setRelationship] = useState("");

  const request = { occasion: occasion.trim(), relationship: relationship.trim() };
  const isComplete = request.occasion !== "" && request.relationship !== "";

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isComplete) onSubmit(request);
  }

  return (
    <form className="flex flex-col gap-6" onSubmit={handleSubmit}>
      <PresetField
        id="occasion"
        label="Occasion"
        placeholder="Or type an occasion"
        presets={OCCASION_PRESETS}
        value={occasion}
        onChange={setOccasion}
      />
      <PresetField
        id="relationship"
        label="Relationship"
        placeholder="Or type a relationship"
        presets={RELATIONSHIP_PRESETS}
        value={relationship}
        onChange={setRelationship}
      />
      <Button type="submit" size="lg" disabled={!isComplete || isLoading}>
        {isLoading ? "Writing suggestions…" : "Suggest messages"}
      </Button>
    </form>
  );
}

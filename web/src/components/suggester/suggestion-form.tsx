"use client";

import { Loader2, Sparkles } from "lucide-react";
import { useState, type SubmitEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { suggestionRequestSchema, type SuggestionRequest } from "@/lib/suggestions/contract";
import { OCCASIONS, OTHER, RELATIONSHIPS } from "@/lib/suggestions/options";
import { ChoiceField, type ChoiceValue } from "./choice-field";

type FieldErrors = Partial<Record<keyof SuggestionRequest, string>>;

interface SuggestionFormProps {
  onSubmit: (input: SuggestionRequest) => void;
  isLoading: boolean;
  serverFieldErrors?: Record<string, string[]>;
}

const EMPTY: ChoiceValue = { choice: null, other: "" };

export function SuggestionForm({ onSubmit, isLoading, serverFieldErrors }: SuggestionFormProps) {
  const [occasion, setOccasion] = useState<ChoiceValue>(EMPTY);
  const [relationship, setRelationship] = useState<ChoiceValue>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();

    const parsed = suggestionRequestSchema.safeParse({
      occasion: resolve(occasion),
      relationship: resolve(relationship),
    });

    if (!parsed.success) {
      const { fieldErrors } = z.flattenError(parsed.error);
      setErrors({ occasion: fieldErrors.occasion?.[0], relationship: fieldErrors.relationship?.[0] });
      return;
    }

    setErrors({});
    onSubmit(parsed.data);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
      <ChoiceField
        legend="Occasion"
        name="occasion"
        options={OCCASIONS}
        value={occasion}
        onChange={(value) => {
          setOccasion(value);
          setErrors((current) => ({ ...current, occasion: undefined }));
        }}
        otherPlaceholder="e.g. Housewarming"
        error={errors.occasion ?? serverFieldErrors?.occasion?.[0]}
        disabled={isLoading}
      />

      <ChoiceField
        legend="Relationship"
        name="relationship"
        options={RELATIONSHIPS}
        value={relationship}
        onChange={(value) => {
          setRelationship(value);
          setErrors((current) => ({ ...current, relationship: undefined }));
        }}
        otherPlaceholder="e.g. Neighbor"
        error={errors.relationship ?? serverFieldErrors?.relationship?.[0]}
        disabled={isLoading}
      />

      <Button type="submit" size="lg" className="h-11 w-full sm:w-auto sm:self-start" disabled={isLoading}>
        {isLoading ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
        {isLoading ? "Generating..." : "Suggest messages"}
      </Button>
    </form>
  );
}

function resolve({ choice, other }: ChoiceValue): string | undefined {
  if (!choice) return undefined;
  return choice === OTHER ? other.trim() || undefined : choice;
}

"use client";

import { useRef, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { useSuggestionForm } from "../hooks/use-suggestion-form";
import { useSuggestions } from "../hooks/use-suggestions";
import type { FieldErrors, FieldName } from "../model/fields";
import { invalidFields, SERVER_FIELD_ERROR } from "../model/presenters";
import { OCCASION_PRESETS, RELATIONSHIP_PRESETS } from "../presets";
import { PresetField } from "./preset-field";
import { SuggestionResults } from "./suggestion-results";

const FIELDS = [
  {
    name: "occasion",
    label: "Occasion",
    placeholder: "Or type your own occasion",
    presets: OCCASION_PRESETS,
  },
  {
    name: "relationship",
    label: "Relationship",
    placeholder: "Or type your own relationship",
    presets: RELATIONSHIP_PRESETS,
  },
] as const;

export function SuggestionForm() {
  const form = useSuggestionForm();
  const { state, submit } = useSuggestions();
  const inputs = useRef<Partial<Record<FieldName, HTMLInputElement | null>>>({});
  const results = useRef<HTMLDivElement>(null);

  async function send(request: Parameters<typeof submit>[0]) {
    const error = await submit(request);
    if (!error) return;
    const errors: FieldErrors = {};
    for (const field of invalidFields(error)) errors[field] = SERVER_FIELD_ERROR;
    form.showErrors(errors);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const validation = form.validate();
    if (validation.valid) void send(validation.request);
    else inputs.current[validation.firstInvalid]?.focus();
  }

  function handleRegenerate() {
    if (state.status === "idle") return;
    // The button unmounts while loading; keep keyboard focus next to the new results.
    results.current?.focus();
    void send({ ...state.request, regenerate: true });
  }

  return (
    <div className="flex flex-col gap-8">
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6">
        {FIELDS.map(({ name, label, placeholder, presets }) => (
          <PresetField
            key={name}
            name={name}
            label={label}
            placeholder={placeholder}
            presets={presets}
            value={form.values[name]}
            activePreset={form.activeChips[name]}
            error={form.errors[name]}
            inputRef={(node) => {
              inputs.current[name] = node;
            }}
            onType={(value) => form.type(name, value)}
            onSelect={(preset) => form.selectChip(name, preset)}
          />
        ))}
        <Button type="submit" className="h-12 text-base" disabled={state.status === "loading"}>
          Get suggestions
        </Button>
      </form>
      <div ref={results} tabIndex={-1} className="flex flex-col gap-4 outline-none">
        <SuggestionResults state={state} onRegenerate={handleRegenerate} />
      </div>
    </div>
  );
}

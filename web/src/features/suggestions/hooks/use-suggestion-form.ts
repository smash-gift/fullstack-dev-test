import { SuggestionRequestSchema, type SuggestionRequest } from "@gift/contracts";
import { useState } from "react";
import { FIELD_NAMES, type FieldErrors, type FieldName } from "../model/fields";

type Values = Record<FieldName, string>;
type Chips = Partial<Record<FieldName, string>>;

export type ValidationResult =
  { valid: true; request: SuggestionRequest } | { valid: false; firstInvalid: FieldName };

export function useSuggestionForm() {
  const [values, setValues] = useState<Values>({ occasion: "", relationship: "" });
  const [activeChips, setActiveChips] = useState<Chips>({});
  const [errors, setErrors] = useState<FieldErrors>({});

  function update(field: FieldName, value: string, chip?: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setActiveChips((current) => ({ ...current, [field]: chip }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function validate(): ValidationResult {
    const result = SuggestionRequestSchema.safeParse(values);
    if (result.success) {
      setErrors({});
      return { valid: true, request: result.data };
    }
    const next: FieldErrors = {};
    for (const issue of result.error.issues) {
      const field = FIELD_NAMES.find((name) => name === issue.path[0]);
      if (field) next[field] ??= issue.message;
    }
    setErrors(next);
    return {
      valid: false,
      firstInvalid: FIELD_NAMES.find((name) => next[name]) ?? FIELD_NAMES[0],
    };
  }

  return {
    values,
    activeChips,
    errors,
    type: (field: FieldName, value: string) => update(field, value),
    selectChip: (field: FieldName, preset: string) => update(field, preset, preset),
    showErrors: (next: FieldErrors) => setErrors(next),
    validate,
  };
}

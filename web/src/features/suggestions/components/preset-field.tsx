import type { Ref } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface PresetFieldProps {
  name: string;
  label: string;
  placeholder: string;
  presets: readonly string[];
  value: string;
  activePreset?: string;
  error?: string;
  inputRef?: Ref<HTMLInputElement>;
  onType: (value: string) => void;
  onSelect: (preset: string) => void;
}

/** Preset chips above a free-text input (SPEC §11.3). */
export function PresetField({
  name,
  label,
  placeholder,
  presets,
  value,
  activePreset,
  error,
  inputRef,
  onType,
  onSelect,
}: PresetFieldProps) {
  const inputId = `${name}-input`;
  const labelId = `${name}-label`;
  const errorId = `${name}-error`;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Label id={labelId} htmlFor={inputId} className="text-base">
        {label}
      </Label>
      <div role="group" aria-labelledby={labelId} className="flex flex-wrap gap-2">
        {presets.map((preset) => (
          <Button
            key={preset}
            type="button"
            variant={activePreset === preset ? "default" : "outline"}
            aria-pressed={activePreset === preset}
            className="h-11 min-w-11 rounded-full px-4"
            onClick={() => onSelect(preset)}
          >
            {preset}
          </Button>
        ))}
      </div>
      <Input
        ref={inputRef}
        id={inputId}
        name={name}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        enterKeyHint="go"
        aria-required="true"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className="h-11"
        onChange={(event) => onType(event.target.value)}
      />
      {error ? (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

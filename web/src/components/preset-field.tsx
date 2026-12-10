"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type PresetFieldProps = {
  id: string;
  label: string;
  placeholder: string;
  presets: readonly string[];
  value: string;
  onChange: (value: string) => void;
};

/** A text field with clickable presets: pick a common value or type your own. */
export function PresetField({
  id,
  label,
  placeholder,
  presets,
  value,
  onChange,
}: PresetFieldProps) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <fieldset className="flex flex-wrap gap-2" aria-label={`${label} presets`}>
        {presets.map((preset) => {
          const selected = value.trim().toLowerCase() === preset.toLowerCase();
          return (
            <Button
              key={preset}
              type="button"
              size="sm"
              variant={selected ? "default" : "outline"}
              aria-pressed={selected}
              onClick={() => onChange(preset)}
            >
              {preset}
            </Button>
          );
        })}
      </fieldset>
      <Input
        id={id}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        maxLength={40}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

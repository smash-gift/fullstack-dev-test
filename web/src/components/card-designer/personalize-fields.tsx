"use client";

import { cn } from "cn";
import { ChevronDownIcon, LockIcon } from "lucide-react";
import { useState } from "react";

import { StepNumber } from "@/components/choice-field";
import { Input } from "@/components/ui/input";
import {
  CARD_FONTS,
  type CardFontId,
  DEFAULT_SIGN_OFF,
  type Personalization,
} from "@/lib/card-fonts";

const MAX_NAME_LENGTH = 30;
const FIELD = "h-10 rounded-md bg-white px-4";

type PersonalizeFieldsProps = {
  value: Personalization;
  onChange: (value: Personalization) => void;
};

/**
 * Optional touches for the card: names, sign-off and font. They are only drawn on the card:
 * they are never sent to the server, so the suggested messages stay reusable for everyone.
 */
export function PersonalizeFields({ value, onChange }: PersonalizeFieldsProps) {
  const [isOpen, setIsOpen] = useState(false);
  const set = (patch: Partial<Personalization>) => onChange({ ...value, ...patch });

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-3">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls="personalize-fields"
          className="flex items-center gap-1.5 rounded-md font-heading text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          onClick={() => setIsOpen((open) => !open)}
        >
          <StepNumber value={3} />
          Personalize <span className="font-normal text-muted-foreground">(optional)</span>
          <ChevronDownIcon
            aria-hidden
            className={cn(
              "size-4 text-muted-foreground transition-transform",
              isOpen && "rotate-180",
            )}
          />
        </button>
      </legend>
      {isOpen && (
        <div
          id="personalize-fields"
          className="flex animate-in flex-col gap-3 duration-200 fade-in slide-in-from-top-1"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 text-sm">
              <label htmlFor="card-to">To</label>
              <Input
                id="card-to"
                value={value.to}
                maxLength={MAX_NAME_LENGTH}
                autoComplete="off"
                placeholder="Their name"
                className={FIELD}
                onChange={(event) => set({ to: event.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1.5 text-sm">
              <label htmlFor="card-from">From</label>
              <Input
                id="card-from"
                value={value.from}
                maxLength={MAX_NAME_LENGTH}
                autoComplete="off"
                placeholder="Your name"
                className={FIELD}
                onChange={(event) => set({ from: event.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1.5 text-sm">
              <label htmlFor="card-sign-off">Sign-off</label>
              <Input
                id="card-sign-off"
                value={value.signOff}
                maxLength={MAX_NAME_LENGTH}
                autoComplete="off"
                placeholder={DEFAULT_SIGN_OFF}
                className={FIELD}
                onChange={(event) => set({ signOff: event.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1.5 text-sm">
              <label htmlFor="card-font">Font</label>
              <div className="relative">
                <select
                  id="card-font"
                  value={value.font}
                  className={cn(
                    FIELD,
                    "w-full appearance-none border border-input pr-10 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
                  )}
                  onChange={(event) => {
                    const font = CARD_FONTS.find((option) => option.id === event.target.value);
                    if (font) set({ font: font.id satisfies CardFontId });
                  }}
                >
                  {CARD_FONTS.map((font) => (
                    <option key={font.id} value={font.id}>
                      {font.label}
                    </option>
                  ))}
                </select>
                <ChevronDownIcon
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-muted-foreground"
                />
              </div>
            </div>
          </div>
          <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
            <LockIcon aria-hidden className="mt-px size-3.5 shrink-0" />
            Names stay on your device. They only appear on your card and are never sent to our AI
            writer.
          </p>
        </div>
      )}
    </fieldset>
  );
}

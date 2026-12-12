import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import type { SuggestionsInput } from '../types';
import {
  detectLocale,
  LOCALE_LABELS,
  LOCALES,
  OCCASION_KINDS,
  OCCASION_LABELS,
  RELATIONSHIP_KINDS,
  RELATIONSHIP_LABELS,
  type LocaleCode,
  type OccasionKind,
  type RelationshipKind,
} from '../kinds';
import { normaliseLabel, validateLabel } from '../label-validation';
import { KindField } from './kind-field';

export interface SuggestionFormProps {
  pending: boolean;
  onSubmit: (input: SuggestionsInput) => void;
}

function kindInput<K extends string>(kind: K, label: string): { kind: K; label?: string } {
  // A known kind must NOT carry a label (backend rule), so the label only travels with "other".
  return kind === 'other' ? { kind, label: normaliseLabel(label) } : { kind };
}

/** Presentational: props in, events out. */
export function SuggestionForm({ pending, onSubmit }: SuggestionFormProps) {
  const [occasion, setOccasion] = useState<OccasionKind>('birthday');
  const [occasionLabel, setOccasionLabel] = useState('');
  const [relationship, setRelationship] = useState<RelationshipKind>('friend');
  const [relationshipLabel, setRelationshipLabel] = useState('');
  const [occasionShown, setOccasionShown] = useState(false);
  const [relationshipShown, setRelationshipShown] = useState(false);
  const localeRef = useRef<HTMLSelectElement>(null);
  const localeTouched = useRef(false);
  const occasionInput = useRef<HTMLInputElement | null>(null);
  const relationshipInput = useRef<HTMLInputElement | null>(null);

  // The server render cannot know the browser language, so the select starts on "en" and is
  // corrected after hydration (setting the DOM value avoids a hydration mismatch) unless the
  // user already picked something.
  useEffect(() => {
    if (!localeTouched.current && localeRef.current !== null) {
      localeRef.current.value = detectLocale(navigator.language);
    }
  }, []);

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return; // aria-disabled does not stop Enter, so guard here too
    const occasionInvalid = occasion === 'other' && validateLabel(occasionLabel) !== null;
    const relationshipInvalid =
      relationship === 'other' && validateLabel(relationshipLabel) !== null;
    if (occasionInvalid || relationshipInvalid) {
      setOccasionShown(true);
      setRelationshipShown(true);
      (occasionInvalid ? occasionInput : relationshipInput).current?.focus();
      return;
    }
    const locale = localeRef.current?.value as LocaleCode | undefined;
    onSubmit({
      occasion: kindInput(occasion, occasionLabel),
      relationship: kindInput(relationship, relationshipLabel),
      locale: locale ?? 'en',
    });
  }

  return (
    <form className="form" aria-label="Suggestion request" noValidate onSubmit={handleSubmit}>
      <KindField
        legend="Occasion"
        name="occasion"
        kinds={OCCASION_KINDS}
        kindLabels={OCCASION_LABELS}
        kind={occasion}
        label={occasionLabel}
        showErrors={occasionShown}
        onKindChange={(value) => {
          setOccasion(value as OccasionKind);
        }}
        onLabelChange={setOccasionLabel}
        onLabelBlur={() => {
          setOccasionShown(true);
        }}
        labelInputRef={(element) => {
          occasionInput.current = element;
        }}
      />
      <KindField
        legend="Relationship"
        name="relationship"
        kinds={RELATIONSHIP_KINDS}
        kindLabels={RELATIONSHIP_LABELS}
        kind={relationship}
        label={relationshipLabel}
        showErrors={relationshipShown}
        onKindChange={(value) => {
          setRelationship(value as RelationshipKind);
        }}
        onLabelChange={setRelationshipLabel}
        onLabelBlur={() => {
          setRelationshipShown(true);
        }}
        labelInputRef={(element) => {
          relationshipInput.current = element;
        }}
      />
      <div className="field">
        <label htmlFor="suggestion-locale">Language of the message</label>
        <select
          id="suggestion-locale"
          ref={localeRef}
          name="locale"
          defaultValue="en"
          onChange={() => {
            localeTouched.current = true;
          }}
        >
          {LOCALES.map((value) => (
            <option key={value} value={value}>
              {LOCALE_LABELS[value]}
            </option>
          ))}
        </select>
      </div>
      <button
        type="submit"
        aria-disabled={pending ? 'true' : undefined}
        onClick={(event) => {
          // aria-disabled keeps focus on the button; swallow the click instead of submitting.
          if (pending) event.preventDefault();
        }}
      >
        Suggest messages
      </button>
    </form>
  );
}

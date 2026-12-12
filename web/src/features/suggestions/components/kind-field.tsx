import { useId } from 'react';
import { labelLength, MAX_LABEL_LENGTH, validateLabel } from '../label-validation';

export interface KindFieldProps {
  legend: string;
  name: string;
  kinds: readonly string[];
  kindLabels: Readonly<Record<string, string>>;
  kind: string;
  label: string;
  /** Show the label error (after blur or a submit attempt). */
  showErrors: boolean;
  onKindChange: (kind: string) => void;
  onLabelChange: (label: string) => void;
  onLabelBlur: () => void;
  /** Lets the form focus the first invalid input. */
  labelInputRef: (element: HTMLInputElement | null) => void;
}

/** One select plus, for "Other", a labelled free-text input with a live counter. */
export function KindField({
  legend,
  name,
  kinds,
  kindLabels,
  kind,
  label,
  showErrors,
  onKindChange,
  onLabelChange,
  onLabelBlur,
  labelInputRef,
}: KindFieldProps) {
  const id = useId();
  const selectId = `${id}-select`;
  const labelId = `${id}-label`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const other = kind === 'other';
  const error = other && showErrors ? validateLabel(label) : null;

  return (
    <>
      <div className="field">
        <label htmlFor={selectId}>{legend}</label>
        <select
          id={selectId}
          name={name}
          value={kind}
          onChange={(event) => {
            onKindChange(event.target.value);
          }}
        >
          {kinds.map((value) => (
            <option key={value} value={value}>
              {kindLabels[value]}
            </option>
          ))}
        </select>
      </div>
      {other && (
        <div className="field">
          <label htmlFor={labelId}>{`${legend}: describe it`}</label>
          <input
            id={labelId}
            ref={labelInputRef}
            name={`${name}-label`}
            type="text"
            value={label}
            maxLength={MAX_LABEL_LENGTH}
            autoComplete="off"
            required
            aria-invalid={error === null ? undefined : true}
            aria-describedby={error === null ? hintId : `${hintId} ${errorId}`}
            onChange={(event) => {
              onLabelChange(event.target.value);
            }}
            onBlur={onLabelBlur}
          />
          <p id={hintId} className="hint">
            {`${String(labelLength(label))}/${String(MAX_LABEL_LENGTH)} characters`}
          </p>
          <p id={errorId} className="error" role="alert">
            {error}
          </p>
        </div>
      )}
    </>
  );
}

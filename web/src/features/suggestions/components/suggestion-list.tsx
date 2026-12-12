import type { CopyStatus } from '../types';

export interface SuggestionListProps {
  suggestions: readonly { id: string; text: string }[];
  copyStatus: CopyStatus;
  onCopy: (id: string, text: string) => void;
}

export function SuggestionList({ suggestions, copyStatus, onCopy }: SuggestionListProps) {
  const position =
    copyStatus.state === 'idle'
      ? 0
      : suggestions.findIndex((item) => item.id === copyStatus.id) + 1;
  const announcement =
    copyStatus.state === 'copied'
      ? `Copied suggestion ${String(position)}`
      : copyStatus.state === 'failed'
        ? `Could not copy suggestion ${String(position)}. Select the text and copy it manually.`
        : '';
  return (
    <>
      <ol className="suggestions">
        {suggestions.map((item, index) => (
          <li key={item.id}>
            <p className="suggestion-text">{item.text}</p>
            <button
              type="button"
              onClick={() => {
                onCopy(item.id, item.text);
              }}
            >
              {/* "Copy" alone is ambiguous in a list: the number tells which one. */}
              {`Copy suggestion ${String(index + 1)}`}
            </button>
          </li>
        ))}
      </ol>
      {/* Always mounted so the inserted text is announced. */}
      <div role="status" className="status">
        {announcement}
      </div>
    </>
  );
}

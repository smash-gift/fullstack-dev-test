import type { Suggestion } from '@/features/gift-message/model/contract';
import { SuggestionCard } from './suggestion-card';

type SuggestionListProps = {
  suggestions: Suggestion[];
  onCopy: (text: string) => void;
};

export function SuggestionList({ suggestions, onCopy }: SuggestionListProps) {
  return (
    <ul className="flex flex-col gap-3">
      {suggestions.map(({ id, text }) => (
        <li key={id}>
          <SuggestionCard text={text} onCopy={onCopy} />
        </li>
      ))}
    </ul>
  );
}

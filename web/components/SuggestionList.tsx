interface SuggestionListProps {
  suggestions: string[];
  fallback: boolean;
}

export function SuggestionList({ suggestions, fallback }: SuggestionListProps) {
  return (
    <section className="results" aria-labelledby="results-title">
      <h2 id="results-title">Sugestões</h2>

      {fallback ? (
        <p className="notice" role="status">
          A IA está indisponível neste momento. Estas são sugestões genéricas, feitas para você não
          ficar sem opção.
        </p>
      ) : null}

      <ol className="suggestion-list">
        {suggestions.map((message, index) => (
          <li key={`${index}-${message}`} className="suggestion">
            <p>{message}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

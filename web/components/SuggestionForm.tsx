'use client';

import { useState, type FormEvent } from 'react';
import type { SuggestionRequest } from '@/lib/types';

const OCCASIONS = [
  { value: 'birthday', label: 'Aniversário' },
  { value: 'wedding', label: 'Casamento' },
  { value: 'thank-you', label: 'Agradecimento' },
  { value: 'other', label: 'Outro (digitar)' },
];

const RELATIONSHIPS = [
  { value: 'friend', label: 'Amigo(a)' },
  { value: 'colleague', label: 'Colega de trabalho' },
  { value: 'parent', label: 'Pai / Mãe' },
  { value: 'other', label: 'Outro (digitar)' },
];

interface SuggestionFormProps {
  isLoading: boolean;
  onSubmit: (input: SuggestionRequest) => void;
}

export function SuggestionForm({ isLoading, onSubmit }: SuggestionFormProps) {
  const [occasion, setOccasion] = useState('birthday');
  const [relationship, setRelationship] = useState('friend');
  const [customOccasion, setCustomOccasion] = useState('');
  const [customRelationship, setCustomRelationship] = useState('');
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const occasionValue = occasion === 'other' ? customOccasion.trim() : occasion;
    const relationshipValue = relationship === 'other' ? customRelationship.trim() : relationship;

    if (!occasionValue || !relationshipValue) {
      setError('Preencha a ocasião e o relacionamento para gerar as sugestões.');
      return;
    }

    setError(null);
    onSubmit({ occasion: occasionValue, relationship: relationshipValue });
  }

  return (
    <form className="card form" onSubmit={handleSubmit} aria-busy={isLoading}>
      <div className="field">
        <label htmlFor="occasion">Ocasião</label>
        <select
          id="occasion"
          value={occasion}
          onChange={(event) => {
            setOccasion(event.target.value);
            setError(null);
          }}
          disabled={isLoading}
        >
          {OCCASIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        {occasion === 'other' ? (
          <input
            type="text"
            aria-label="Descreva a ocasião"
            placeholder="Ex.: formatura, mudança de casa, aposentadoria"
            value={customOccasion}
            maxLength={80}
            onChange={(event) => {
              setCustomOccasion(event.target.value);
              setError(null);
            }}
            disabled={isLoading}
          />
        ) : null}
      </div>

      <div className="field">
        <label htmlFor="relationship">Relacionamento</label>
        <select
          id="relationship"
          value={relationship}
          onChange={(event) => {
            setRelationship(event.target.value);
            setError(null);
          }}
          disabled={isLoading}
        >
          {RELATIONSHIPS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        {relationship === 'other' ? (
          <input
            type="text"
            aria-label="Descreva o relacionamento"
            placeholder="Ex.: vizinho, madrinha, primo distante"
            value={customRelationship}
            maxLength={80}
            onChange={(event) => {
              setCustomRelationship(event.target.value);
              setError(null);
            }}
            disabled={isLoading}
          />
        ) : null}
      </div>

      {error ? (
        <p className="inline-error" role="alert">
          {error}
        </p>
      ) : null}

      <button type="submit" disabled={isLoading}>
        {isLoading ? 'Gerando...' : 'Gerar sugestões'}
      </button>

      <p className="hint">As sugestões são ideias prontas para você adaptar no cartão.</p>
    </form>
  );
}

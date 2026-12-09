import { describe, expect, it } from 'vitest';
import {
  buildSuggestionRequest,
  suggestionFormSchema,
} from './build-suggestion-request';

const VALUES = {
  occasion: 'Aniversário',
  relationship: 'Amiga',
  tone: 'funny',
} as const;

describe('buildSuggestionRequest', () => {
  it('normalizes the labels', () => {
    const request = buildSuggestionRequest(
      // A decomposed "ã" and the curly apostrophe of iOS keyboards.
      {
        occasion: '  Dia  das   Mães ',
        relationship: 'Sogra d’Ana',
        tone: 'formal',
      },
      [],
    );

    expect(request).toEqual({
      occasion: 'Dia das Mães',
      relationship: "Sogra d'Ana",
      tone: 'formal',
      exclude: [],
    });
  });

  it.each(['a', "- '", 'Amiga 2', 'a'.repeat(51)])(
    'refuses %j with a message for the form',
    (occasion) => {
      const result = suggestionFormSchema.safeParse({ ...VALUES, occasion });

      expect(result.error?.issues[0]?.message).toBe(
        'Use de 2 a 50 letras, espaços, hífens ou apóstrofos.',
      );
    },
  );

  it('excludes the 6 most recent messages the API can compare', () => {
    const shown = ['A', 'B', 'C', 'D', 'E', 'x'.repeat(201), 'F', '  G  '];

    const { exclude } = buildSuggestionRequest(VALUES, shown);

    expect(exclude).toEqual(['B', 'C', 'D', 'E', 'F', 'G']);
  });
});

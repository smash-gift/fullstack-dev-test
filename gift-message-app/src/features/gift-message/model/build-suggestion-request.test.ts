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
  it('sends a label from the list as its id, whatever its case', () => {
    const request = buildSuggestionRequest(
      {
        occasion: ' dia das MÃES ',
        relationship: 'Professora',
        tone: 'formal',
      },
      [],
    );

    expect(request).toEqual({
      occasion: 'mothers_day',
      relationship: 'female_teacher',
      tone: 'formal',
      exclude: [],
    });
  });

  it('sends typed text outside the list, normalized', () => {
    const request = buildSuggestionRequest(
      // The curly apostrophe of iOS keyboards.
      {
        occasion: '  Bodas  de   prata ',
        relationship: 'Sogra d’Ana',
        tone: 'formal',
      },
      [],
    );

    expect(request).toMatchObject({
      occasion: 'Bodas de prata',
      relationship: "Sogra d'Ana",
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

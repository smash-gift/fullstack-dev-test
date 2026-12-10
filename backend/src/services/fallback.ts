import type { SuggestionRequest } from '../types';

type OccasionKind = 'birthday' | 'wedding' | 'thank-you' | 'generic';

const TEMPLATES: Record<OccasionKind, string[]> = {
  birthday: [
    'Feliz aniversário! Que este novo ano de vida seja cheio de alegrias e conquistas.',
    'Parabéns pelo seu dia! Desejo saúde, boas companhias e muitos motivos para sorrir.',
    'Que o seu aniversário seja tão especial quanto a sua presença na minha vida.',
  ],
  wedding: [
    'Parabéns pelo casamento! Que a vida a dois seja feita de parceria, carinho e boas histórias.',
    'Desejo a vocês um caminho cheio de amor, respeito e cumplicidade.',
    'Que este novo começo seja só o primeiro capítulo de uma vida linda juntos.',
  ],
  'thank-you': [
    'Gratidão pela atenção e pelo carinho: a sua ajuda fez toda a diferença.',
    'Muito obrigado por estar por perto. Sou grato por tudo o que você fez.',
    'Um agradecimento sincero: o seu gesto ficou guardado comigo.',
  ],
  generic: [
    'Com todo o meu carinho, desejo que este presente ilumine o seu dia.',
    'Um pequeno presente, com um sentimento enorme: você merece o melhor.',
    'Que este gesto traga um sorriso e lembre o quanto você é especial.',
  ],
};

const KEYWORDS: Array<{ kind: OccasionKind; words: string[] }> = [
  { kind: 'birthday', words: ['birthday', 'aniversario', 'aniversário', 'niver'] },
  { kind: 'wedding', words: ['wedding', 'casamento', 'matrimonio', 'matrimônio'] },
  {
    kind: 'thank-you',
    words: ['thank', 'agradec', 'obrigad', 'gratidao', 'gratidão'],
  },
];

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .trim();
}

function classifyOccasion(occasion: string): OccasionKind {
  const normalized = normalize(occasion);

  for (const entry of KEYWORDS) {
    if (entry.words.some((word) => normalized.includes(normalize(word)))) {
      return entry.kind;
    }
  }

  return 'generic';
}

/**
 * Deterministic, LLM-free messages returned when the provider is unavailable.
 *
 * Deliberately based on the occasion only: it keeps the text safe and predictable
 * (no invented names, no relationship-specific assumptions) and makes the
 * fallback trivially testable.
 */
export function buildFallbackSuggestions(input: SuggestionRequest): string[] {
  return [...TEMPLATES[classifyOccasion(input.occasion)]];
}

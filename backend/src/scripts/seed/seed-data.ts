import type {
  LocaleCode,
  OccasionKind,
  RelationshipKind,
} from '../../modules/suggestions/index.js';

// Seed data lives in code (typed, reviewed, versioned). It holds NO secrets: the demo password
// comes from the environment (see seed-config.ts).

export interface FallbackTemplateSeed {
  // No id field: the document id is derived with fallbackTemplateId (the same builder the reader
  // uses), so re-seeding overwrites the same document and writer and reader cannot drift.
  readonly occasion: OccasionKind;
  readonly relationship: RelationshipKind;
  readonly locale: LocaleCode;
  // The same shape the code-default catalog serves: a 2 to 3 message set per (occasion,
  // relationship, locale), because the fallback provider returns a whole SuggestionSet.
  readonly texts: readonly string[];
}

export interface TenantSeed {
  readonly id: string;
  readonly name: string;
  readonly brandVoice: string;
  readonly defaultTone: string;
  readonly defaultLocale: LocaleCode;
  readonly monthlyQuota: number;
  readonly fallbackTemplates: readonly FallbackTemplateSeed[];
  readonly demoUser: { readonly uid: string; readonly email: string };
}

export const TENANT_SEEDS: readonly TenantSeed[] = [
  {
    id: 'acme',
    name: 'Acme Gifts',
    brandVoice:
      'Friendly and warm, like a close friend writing a note by hand. Short sentences, positive energy, never stiff.',
    defaultTone: 'warm',
    defaultLocale: 'en',
    monthlyQuota: 50,
    fallbackTemplates: [
      {
        occasion: 'birthday',
        relationship: 'friend',
        locale: 'en',
        texts: [
          'Happy birthday, my friend! May your day be as bright and fun as you are.',
          'Another year older and still the best company. Happy birthday, cheers to you!',
        ],
      },
      {
        occasion: 'thank-you',
        relationship: 'other',
        locale: 'en',
        texts: [
          'Thank you from the bottom of my heart. You made my day, and I will not forget it!',
          'Thank you so much, it truly meant the world to me.',
        ],
      },
      {
        occasion: 'wedding',
        relationship: 'other',
        locale: 'en',
        texts: [
          'Congratulations to the happy couple! Wishing you a lifetime of love and laughter.',
          'Heartfelt congratulations on your wedding! Here is to a beautiful life together.',
        ],
      },
    ],
    demoUser: { uid: 'demo-acme', email: 'demo@acme.test' },
  },
  {
    id: 'globex',
    name: 'Globex Presentes',
    brandVoice:
      'Formal and respectful, courteous vocabulary, complete sentences. Avoid slang and exclamation marks in excess.',
    defaultTone: 'formal',
    defaultLocale: 'pt-BR',
    monthlyQuota: 20,
    fallbackTemplates: [
      {
        occasion: 'birthday',
        relationship: 'other',
        locale: 'pt-BR',
        texts: [
          'Receba os nossos cumprimentos pelo seu aniversário, com votos de saúde e muitas realizações.',
          'Em seu anivers�rio, desejamos um novo ciclo repleto de bons momentos e sucesso.',
        ],
      },
      {
        occasion: 'thank-you',
        relationship: 'client',
        locale: 'pt-BR',
        texts: [
          'Agradecemos sinceramente a confiança depositada em nós. Foi um prazer atendê-lo.',
          'Muito obrigado pela prefer�ncia. Estamos sempre � disposi��o para atend�-lo.',
        ],
      },
      {
        occasion: 'congratulations',
        relationship: 'colleague',
        locale: 'pt-BR',
        texts: [
          'Parabéns pela conquista. Seu empenho e dedicação são exemplo para toda a equipe.',
          'Cumprimentamos voc� por este resultado, que reflete o seu profissionalismo.',
        ],
      },
    ],
    demoUser: { uid: 'demo-globex', email: 'demo@globex.test' },
  },
];

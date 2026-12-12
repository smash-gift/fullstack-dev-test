// Mirrors backend/src/modules/suggestions/domain/{occasion,relationship,locale}.ts. The web may not
// import backend code (depcruise rule web-no-backend), so the lists are copied here and
// tools/suggestions-lists-drift.test.ts fails when either side changes alone.
export const OCCASION_KINDS = [
  'birthday',
  'anniversary',
  'wedding',
  'graduation',
  'new-baby',
  'thank-you',
  'congratulations',
  'get-well',
  'holiday',
  'other',
] as const;

export const RELATIONSHIP_KINDS = [
  'friend',
  'partner',
  'spouse',
  'parent',
  'child',
  'sibling',
  'grandparent',
  'colleague',
  'manager',
  'client',
  'teacher',
  'other',
] as const;

export const LOCALES = ['en', 'pt-BR', 'es'] as const;

export type OccasionKind = (typeof OCCASION_KINDS)[number];
export type RelationshipKind = (typeof RELATIONSHIP_KINDS)[number];
export type LocaleCode = (typeof LOCALES)[number];

// Typed as Record so adding a kind without a label is a compile error.
export const OCCASION_LABELS: Readonly<Record<OccasionKind, string>> = {
  birthday: 'Birthday',
  anniversary: 'Anniversary',
  wedding: 'Wedding',
  graduation: 'Graduation',
  'new-baby': 'New baby',
  'thank-you': 'Thank you',
  congratulations: 'Congratulations',
  'get-well': 'Get well',
  holiday: 'Holiday',
  other: 'Other',
};

export const RELATIONSHIP_LABELS: Readonly<Record<RelationshipKind, string>> = {
  friend: 'Friend',
  partner: 'Partner',
  spouse: 'Spouse',
  parent: 'Parent',
  child: 'Child',
  sibling: 'Sibling',
  grandparent: 'Grandparent',
  colleague: 'Colleague',
  manager: 'Manager',
  client: 'Client',
  teacher: 'Teacher',
  other: 'Other',
};

export const LOCALE_LABELS: Readonly<Record<LocaleCode, string>> = {
  en: 'English',
  'pt-BR': 'Português (Brasil)',
  es: 'Español',
};

/** Maps the browser language to a supported locale; anything else (or unknown) is English. */
export function detectLocale(language: string | undefined): LocaleCode {
  const lower = (language ?? '').toLowerCase();
  if (lower === 'pt' || lower.startsWith('pt-')) return 'pt-BR';
  if (lower === 'es' || lower.startsWith('es-')) return 'es';
  return 'en';
}

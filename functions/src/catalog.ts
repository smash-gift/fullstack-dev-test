export const OCCASION_IDS = [
  "birthday",
  "christmas",
  "new-year",
  "mothers-day",
  "fathers-day",
  "valentines",
  "childrens-day",
  "wedding",
  "anniversary",
  "graduation",
  "new-baby",
  "housewarming",
  "thanks",
] as const;

export const RELATIONSHIP_IDS = [
  "friend",
  "partner",
  "spouse",
  "mother",
  "father",
  "child",
  "sibling",
  "grandfather",
  "grandmother",
  "uncle-aunt",
  "cousin",
  "parent-in-law",
  "colleague",
] as const;

export const LANGUAGE_IDS = ["pt", "en", "es"] as const;

export type OccasionId = (typeof OCCASION_IDS)[number];
export type RelationshipId = (typeof RELATIONSHIP_IDS)[number];
export type LanguageId = (typeof LANGUAGE_IDS)[number];

export type ParsedInput = {
  occasion: OccasionId;
  relationship: RelationshipId;
  language: LanguageId;
};

const OCCASION_LABELS: Record<LanguageId, Record<OccasionId, string>> = {
  pt: {
    birthday: "Aniversário",
    christmas: "Natal",
    "new-year": "Ano-Novo",
    "mothers-day": "Dia das Mães",
    "fathers-day": "Dia dos Pais",
    valentines: "Dia dos Namorados",
    "childrens-day": "Dia das Crianças",
    wedding: "Casamento",
    anniversary: "Aniversário de casamento",
    graduation: "Formatura",
    "new-baby": "Nascimento",
    housewarming: "Casa nova",
    thanks: "Agradecimento",
  },
  en: {
    birthday: "Birthday",
    christmas: "Christmas",
    "new-year": "New Year",
    "mothers-day": "Mother's Day",
    "fathers-day": "Father's Day",
    valentines: "Valentine's Day",
    "childrens-day": "Children's Day",
    wedding: "Wedding",
    anniversary: "Anniversary",
    graduation: "Graduation",
    "new-baby": "New baby",
    housewarming: "Housewarming",
    thanks: "Thank you",
  },
  es: {
    birthday: "Cumpleaños",
    christmas: "Navidad",
    "new-year": "Año Nuevo",
    "mothers-day": "Día de la Madre",
    "fathers-day": "Día del Padre",
    valentines: "San Valentín",
    "childrens-day": "Día del Niño",
    wedding: "Boda",
    anniversary: "Aniversario",
    graduation: "Graduación",
    "new-baby": "Nacimiento",
    housewarming: "Casa nueva",
    thanks: "Agradecimiento",
  },
};

const RELATIONSHIP_LABELS: Record<LanguageId, Record<RelationshipId, string>> = {
  pt: {
    friend: "Amigo(a)",
    partner: "Namorado(a)",
    spouse: "Cônjuge",
    mother: "Mãe",
    father: "Pai",
    child: "Filho(a)",
    sibling: "Irmão(ã)",
    grandfather: "Avô",
    grandmother: "Avó",
    "uncle-aunt": "Tio(a)",
    cousin: "Primo(a)",
    "parent-in-law": "Sogro(a)",
    colleague: "Colega",
  },
  en: {
    friend: "Friend",
    partner: "Partner",
    spouse: "Spouse",
    mother: "Mother",
    father: "Father",
    child: "Child",
    sibling: "Sibling",
    grandfather: "Grandfather",
    grandmother: "Grandmother",
    "uncle-aunt": "Uncle or aunt",
    cousin: "Cousin",
    "parent-in-law": "Parent-in-law",
    colleague: "Colleague",
  },
  es: {
    friend: "Amigo(a)",
    partner: "Pareja",
    spouse: "Cónyuge",
    mother: "Madre",
    father: "Padre",
    child: "Hijo(a)",
    sibling: "Hermano(a)",
    grandfather: "Abuelo",
    grandmother: "Abuela",
    "uncle-aunt": "Tío(a)",
    cousin: "Primo(a)",
    "parent-in-law": "Suegro(a)",
    colleague: "Colega",
  },
};

const LANGUAGE_NAMES: Record<LanguageId, string> = {
  pt: "Portuguese",
  en: "English",
  es: "Spanish",
};

export function isOccasion(value: unknown): value is OccasionId {
  return typeof value === "string" && (OCCASION_IDS as readonly string[]).includes(value);
}

export function isRelationship(value: unknown): value is RelationshipId {
  return typeof value === "string" && (RELATIONSHIP_IDS as readonly string[]).includes(value);
}

export function isLanguage(value: unknown): value is LanguageId {
  return typeof value === "string" && (LANGUAGE_IDS as readonly string[]).includes(value);
}

export function occasionLabel(language: LanguageId, occasion: OccasionId): string {
  return OCCASION_LABELS[language][occasion];
}

export function relationshipLabel(language: LanguageId, relationship: RelationshipId): string {
  return RELATIONSHIP_LABELS[language][relationship];
}

export function languageName(language: LanguageId): string {
  return LANGUAGE_NAMES[language];
}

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

export const MAX_MESSAGE_LENGTH = 200;

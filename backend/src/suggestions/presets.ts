/**
 * The occasions and relationships the web app offers as presets. Mirrors `web/src/lib/suggestions.ts`.
 * Only preset pairs are stored in the message bank: the set of keys is fixed (7 × 6), so the bank
 * has a known upper bound and free text can never fill it with junk keys.
 */
export const OCCASION_PRESETS = [
  "Birthday",
  "Wedding",
  "Thank you",
  "Graduation",
  "New baby",
  "Anniversary",
  "Christmas",
] as const;

export const RELATIONSHIP_PRESETS = [
  "Friend",
  "Colleague",
  "Parent",
  "Partner",
  "Sibling",
  "Grandparent",
] as const;

/** A preset occasion and relationship, with the key the message bank stores them under. */
export type PresetPair = {
  key: string;
  occasion: string;
  relationship: string;
};

function normalize(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function findPreset(presets: readonly string[], value: string): string | undefined {
  const wanted = normalize(value);
  return presets.find((preset) => normalize(preset) === wanted);
}

/**
 * The preset pair for an occasion and a relationship, also when they were typed by hand
 * (" thank YOU " is "Thank you"). Undefined when either one is free text.
 */
export function presetPair(occasion: string, relationship: string): PresetPair | undefined {
  const presetOccasion = findPreset(OCCASION_PRESETS, occasion);
  const presetRelationship = findPreset(RELATIONSHIP_PRESETS, relationship);
  if (!presetOccasion || !presetRelationship) return undefined;
  return {
    key: `${normalize(presetOccasion)}:${normalize(presetRelationship)}`,
    occasion: presetOccasion,
    relationship: presetRelationship,
  };
}

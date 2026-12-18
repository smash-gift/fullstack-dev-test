import {
  occasionLabel,
  relationshipLabel,
  type LanguageId,
  type OccasionId,
  type ParsedInput,
} from "./catalog";

export const MAX_MESSAGE_LENGTH = 200;

/** A short wish that already contains the occasion label, so the line reads as a sentence. */
const WISH: Record<LanguageId, Record<OccasionId, (occasion: string) => string>> = {
  pt: {
    birthday: (occasion) => `Feliz ${occasion}`,
    christmas: (occasion) => `Feliz ${occasion}`,
    "new-year": (occasion) => `Feliz ${occasion}`,
    "mothers-day": (occasion) => `Feliz ${occasion}`,
    "fathers-day": (occasion) => `Feliz ${occasion}`,
    valentines: (occasion) => `Feliz ${occasion}`,
    "childrens-day": (occasion) => `Feliz ${occasion}`,
    wedding: (occasion) => `Parabéns pelo ${occasion}`,
    anniversary: (occasion) => `Feliz ${occasion}`,
    graduation: (occasion) => `Parabéns pela ${occasion}`,
    "new-baby": (occasion) => `Parabéns pelo ${occasion}`,
    housewarming: (occasion) => `Boas-vindas à ${occasion}`,
    thanks: (occasion) => `Um ${occasion} sincero`,
  },
  en: {
    birthday: (occasion) => `Happy ${occasion}`,
    christmas: (occasion) => `Merry ${occasion}`,
    "new-year": (occasion) => `Happy ${occasion}`,
    "mothers-day": (occasion) => `Happy ${occasion}`,
    "fathers-day": (occasion) => `Happy ${occasion}`,
    valentines: (occasion) => `Happy ${occasion}`,
    "childrens-day": (occasion) => `Happy ${occasion}`,
    wedding: (occasion) => `Congratulations on your ${occasion}`,
    anniversary: (occasion) => `Happy ${occasion}`,
    graduation: (occasion) => `Congratulations on your ${occasion}`,
    "new-baby": (occasion) => `Congratulations on the ${occasion}`,
    housewarming: (occasion) => `Happy ${occasion}`,
    thanks: (occasion) => `A warm ${occasion}`,
  },
  es: {
    birthday: (occasion) => `Feliz ${occasion}`,
    christmas: (occasion) => `Feliz ${occasion}`,
    "new-year": (occasion) => `Feliz ${occasion}`,
    "mothers-day": (occasion) => `Feliz ${occasion}`,
    "fathers-day": (occasion) => `Feliz ${occasion}`,
    valentines: (occasion) => `Feliz ${occasion}`,
    "childrens-day": (occasion) => `Feliz ${occasion}`,
    wedding: (occasion) => `Felicidades por la ${occasion}`,
    anniversary: (occasion) => `Feliz ${occasion}`,
    graduation: (occasion) => `Felicidades por tu ${occasion}`,
    "new-baby": (occasion) => `Felicidades por el ${occasion}`,
    housewarming: (occasion) => `Feliz ${occasion}`,
    thanks: (occasion) => `Un ${occasion} de corazón`,
  },
};

type Line = (relationship: string, wish: string) => string;

const LINES: Record<LanguageId, [Line, Line, Line]> = {
  pt: [
    (relationship, wish) => `${wish}, ${relationship}. Este presente é para você, com carinho.`,
    (relationship, wish) =>
      `Para você, ${relationship}. ${wish}, e um presente para um momento só seu.`,
    (relationship, wish) => `${relationship}, você importa. ${wish}, e este presente diz isso.`,
  ],
  en: [
    (relationship, wish) => `${wish}, ${relationship}. This gift is for you, with care.`,
    (relationship, wish) =>
      `For you, ${relationship}. ${wish}, and a gift for a moment that is yours.`,
    (relationship, wish) => `${relationship}, you matter. ${wish}, and this gift says so.`,
  ],
  es: [
    (relationship, wish) => `${wish}, ${relationship}. Este regalo es para ti, con cariño.`,
    (relationship, wish) => `Para ti, ${relationship}. ${wish}, y un regalo para un momento tuyo.`,
    (relationship, wish) => `${relationship}, importas. ${wish}, y este regalo lo dice.`,
  ],
};

export function fallbackSuggestions(input: ParsedInput): [string, string, string] {
  const occasion = occasionLabel(input.language, input.occasion);
  const relationship = relationshipLabel(input.language, input.relationship);
  const wish = WISH[input.language][input.occasion](occasion);
  const lines = LINES[input.language].map((line) => line(relationship, wish));
  return [lines[0], lines[1], lines[2]];
}

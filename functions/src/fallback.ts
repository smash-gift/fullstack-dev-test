import {
  occasionLabel,
  relationshipLabel,
  type ParsedInput,
} from "./catalog";

export const MAX_MESSAGE_LENGTH = 200;

type Template = (relationship: string, occasion: string) => string;

const TEMPLATES: Record<ParsedInput["language"], [Template, Template, Template]> = {
  pt: [
    (relationship, occasion) =>
      `${relationship}: ${occasion}. Este presente é para você, com carinho.`,
    (relationship, occasion) =>
      `Para você, ${relationship}. ${occasion}. Um presente para um momento só seu.`,
    (relationship, occasion) =>
      `${occasion}. ${relationship}, você importa, e este presente diz isso.`,
  ],
  en: [
    (relationship, occasion) =>
      `${relationship}: ${occasion}. This gift is for you, with care.`,
    (relationship, occasion) =>
      `For you, ${relationship}. ${occasion}. A gift for a moment that is yours.`,
    (relationship, occasion) =>
      `${occasion}. ${relationship}, you matter, and this gift says so.`,
  ],
  es: [
    (relationship, occasion) =>
      `${relationship}: ${occasion}. Este regalo es para ti, con cariño.`,
    (relationship, occasion) =>
      `Para ti, ${relationship}. ${occasion}. Un regalo para un momento tuyo.`,
    (relationship, occasion) =>
      `${occasion}. ${relationship}, importas, y este regalo lo dice.`,
  ],
};

export function fallbackSuggestions(input: ParsedInput): [string, string, string] {
  const occasion = occasionLabel(input.language, input.occasion);
  const relationship = relationshipLabel(input.language, input.relationship);
  const lines = TEMPLATES[input.language].map((template) => template(relationship, occasion));
  return [lines[0], lines[1], lines[2]];
}

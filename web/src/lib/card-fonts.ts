/** Fonts the person can choose for the writing on the card: salutation, message and signature. */
export const CARD_FONTS = [
  { id: "handwritten", label: "Handwritten", family: "var(--font-caveat)", scale: 1 },
  { id: "flowing", label: "Flowing script", family: "var(--font-dancing)", scale: 0.86 },
  { id: "serif", label: "Classic serif", family: "var(--font-playfair)", scale: 0.7 },
  { id: "modern", label: "Modern", family: "var(--font-sans)", scale: 0.66 },
  { id: "typewriter", label: "Typewriter", family: "var(--font-courier)", scale: 0.64 },
] as const;

export type CardFontId = (typeof CARD_FONTS)[number]["id"];
export type CardFont = (typeof CARD_FONTS)[number];

export function cardFont(id: CardFontId): CardFont {
  return CARD_FONTS.find((font) => font.id === id) ?? CARD_FONTS[0];
}

/** What the person adds to the card themselves. None of it leaves the browser. */
export type Personalization = {
  to: string;
  from: string;
  signOff: string;
  font: CardFontId;
};

export const DEFAULT_SIGN_OFF = "With love";

export const EMPTY_PERSONALIZATION: Personalization = {
  to: "",
  from: "",
  signOff: "",
  font: "handwritten",
};

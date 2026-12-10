/** The decoration drawn around a card's edges. Each one is an SVG in `ornaments.tsx`. */
export type OrnamentKind =
  | "balloons"
  | "sprig"
  | "hearts"
  | "leaves"
  | "fireworks"
  | "night-sky"
  | "baubles"
  | "flowers"
  | "sparkles";

/** A card design for one kind of occasion. Colors are plain CSS values. */
export type OccasionDesign = {
  id: string;
  headline: string;
  /** A short line under the headline, on the front of the card. */
  tagline: string;
  /** `script` for handwritten headlines, `display` for an elegant serif. */
  headlineFont: "script" | "display";
  ornament: OrnamentKind;
  /** Card background. */
  paper: string;
  /** Text color. */
  ink: string;
  /** Main decoration color. */
  accent: string;
  /** Second decoration color. */
  accent2: string;
};

const DESIGNS: (OccasionDesign & { match: RegExp })[] = [
  {
    id: "birthday",
    match: /birth|bday|aniversári/i,
    headline: "Happy Birthday!",
    tagline: "Here's to another wonderful year",
    headlineFont: "script",
    ornament: "balloons",
    paper: "#fff6ee",
    ink: "#5b2333",
    accent: "#e0567a",
    accent2: "#f2b134",
  },
  {
    id: "wedding",
    match: /wedd|marri|engag|casament|noiv/i,
    headline: "Happily Ever After",
    tagline: "Two hearts, one beautiful journey",
    headlineFont: "display",
    ornament: "sprig",
    paper: "#fdfbf6",
    ink: "#4a3f35",
    accent: "#b8924a",
    accent2: "#d9c29a",
  },
  {
    id: "anniversary",
    match: /anniv|years together|bodas/i,
    headline: "Happy Anniversary",
    tagline: "Still the best love story",
    headlineFont: "script",
    ornament: "hearts",
    paper: "#5a1424",
    ink: "#fbe9d7",
    accent: "#e3b866",
    accent2: "#f08ca0",
  },
  {
    id: "thanks",
    match: /thank|grat|obrigad|appreciat/i,
    headline: "Thank You",
    tagline: "For everything you do",
    headlineFont: "script",
    ornament: "leaves",
    paper: "#f3f5ec",
    ink: "#2f4a3a",
    accent: "#6f9a6b",
    accent2: "#c9a66b",
  },
  {
    id: "graduation",
    match: /grad|formatur|diploma|degree/i,
    headline: "Congratulations!",
    tagline: "The future is yours",
    headlineFont: "display",
    ornament: "fireworks",
    paper: "#14213d",
    ink: "#f5f1e6",
    accent: "#e9c46a",
    accent2: "#f4a261",
  },
  {
    id: "baby",
    match: /baby|bebê|bebe|newborn|shower|nasciment/i,
    headline: "Welcome, Little One",
    tagline: "A little miracle has arrived",
    headlineFont: "script",
    ornament: "night-sky",
    paper: "#f2f6fc",
    ink: "#34495e",
    accent: "#8fb8de",
    accent2: "#f4b6c2",
  },
  {
    id: "holiday",
    match: /christmas|xmas|holiday|natal|noel/i,
    headline: "Merry Christmas",
    tagline: "Peace, joy and warm wishes",
    headlineFont: "script",
    ornament: "baubles",
    paper: "#8e1b22",
    ink: "#fbefd5",
    accent: "#e6c07b",
    accent2: "#2f6b4f",
  },
  {
    id: "mothers-day",
    match: /mother|mom|mum|mães|maes/i,
    headline: "For You, Mom",
    tagline: "With all my love",
    headlineFont: "script",
    ornament: "flowers",
    paper: "#fdf3f4",
    ink: "#6b2c3e",
    accent: "#d77a91",
    accent2: "#8fae7e",
  },
];

const DEFAULT_DESIGN: OccasionDesign = {
  id: "default",
  headline: "With Best Wishes",
  tagline: "Thinking of you",
  headlineFont: "display",
  ornament: "sparkles",
  paper: "#f7f5ff",
  ink: "#290e43",
  accent: "#6a23a9",
  accent2: "#e0567a",
};

/**
 * Picks the card design from whatever the person chose or typed as the occasion. Free text
 * that names a known occasion ("Christmas party") gets its design; anything else gets the
 * default design, with the person's own words as the headline.
 */
export function designForOccasion(occasion: string): OccasionDesign {
  const text = occasion.trim();
  if (!text) return DEFAULT_DESIGN;
  const design = DESIGNS.find((candidate) => candidate.match.test(text));
  if (design) return design;
  return { ...DEFAULT_DESIGN, headline: text.replace(/\b\p{Ll}/gu, (c) => c.toUpperCase()) };
}

/**
 * Curated messages served when the LLM cannot answer. They never mention the relationship,
 * so they read well whatever the person typed.
 */
const FALLBACK_BY_OCCASION: Readonly<Record<string, readonly string[]>> = {
  birthday: [
    "Happy birthday! Wishing you a year full of good moments and great company.",
    "Here's to another year of you. Have a wonderful birthday!",
    "Wishing you a birthday as bright as you are, and a year to match.",
  ],
  wedding: [
    "Congratulations on your wedding! Wishing you a lifetime of love and laughter together.",
    "Here's to a beautiful beginning and a love that keeps growing. Congratulations!",
    "Wishing you both every happiness as you start this new chapter together.",
  ],
  "thank you": [
    "Thank you so much. Your kindness means more than words can say.",
    "A small gift to say a big thank you. I truly appreciate you.",
    "Thanks for everything you do. It doesn't go unnoticed.",
  ],
  graduation: [
    "Congratulations, graduate! All your hard work paid off. The future is yours.",
    "So proud of everything you've achieved. Here's to the next big adventure!",
    "Congratulations on your graduation. May this be the first of many milestones.",
  ],
  "new baby": [
    "Congratulations on your new arrival! Wishing your growing family all the joy in the world.",
    "Welcome to the world, little one! Wishing you all sleepy nights and happy days.",
    "So happy for you and your new bundle of joy. Congratulations!",
  ],
  anniversary: [
    "Happy anniversary! Here's to many more years of love and adventures together.",
    "Celebrating you both today. Wishing you a very happy anniversary.",
    "Cheers to another year of love, laughter and making memories together.",
  ],
};

const GENERIC_FALLBACK = [
  "Wishing you all the best on this special occasion.",
  "A little something to celebrate you. Enjoy!",
  "Sending warm wishes and a big smile your way.",
] as const;

export function fallbackSuggestions(occasion: string): string[] {
  const key = occasion.trim().toLowerCase();
  return [...(FALLBACK_BY_OCCASION[key] ?? GENERIC_FALLBACK)];
}

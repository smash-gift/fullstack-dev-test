const FALLBACK_BY_OCCASION = new Map<string, string[]>(Object.entries({
  birthday: [
    "Happy birthday! Wishing you a year full of joy, health and great moments.",
    "Another trip around the sun! Hope this gift makes your day even better.",
    "Happy birthday! May all your wishes come true this year.",
  ],
  wedding: [
    "Congratulations on your wedding! Wishing you a lifetime of love and happiness.",
    "Here's to love, laughter and happily ever after. Congratulations!",
    "Best wishes on your wedding day and for all the adventures ahead.",
  ],
  "thank you": [
    "Thank you so much! Your kindness means more than words can say.",
    "A small token of my gratitude for everything you've done.",
    "Thanks for being amazing. I truly appreciate you.",
  ],
  anniversary: [
    "Happy anniversary! Here's to many more years of love together.",
    "Celebrating you and all the beautiful moments you've shared.",
    "Happy anniversary! Wishing you continued love and happiness.",
  ],
  graduation: [
    "Congratulations, graduate! So proud of everything you've achieved.",
    "You did it! Wishing you success in the next chapter.",
    "Hard work pays off. Congratulations on your graduation!",
  ],
}));

const GENERIC_FALLBACK = [
  "Wishing you all the best. Enjoy this gift!",
  "A little something to brighten your day. You deserve it!",
  "Sending you warm wishes and a big smile with this gift.",
];

export function fallbackSuggestions(occasion: string): string[] {
  const key = occasion.trim().toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ");
  return FALLBACK_BY_OCCASION.get(key) ?? GENERIC_FALLBACK;
}

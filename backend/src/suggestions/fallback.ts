import type { Message } from "./message-bank.js";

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
  christmas: [
    "Merry Christmas! Wishing you a season full of warmth, joy and good company.",
    "May your Christmas be merry and bright, and your new year even brighter.",
    "Sending you warm wishes and happy moments this Christmas.",
  ],
};

const GENERIC_FALLBACK = [
  "Wishing you all the best on this special occasion.",
  "A little something to celebrate you. Enjoy!",
  "Sending warm wishes and a big smile your way.",
] as const;

function withIds(group: string, texts: readonly string[]): Message[] {
  return texts.map((text, index) => ({ id: `fb-${group}-${index + 1}`, text }));
}

/**
 * Curated messages for an occasion: its own first, then the generic ones. Each has a fixed id,
 * so "different ones" works here too: messages in `seen` come last.
 * They are never stored in the message bank.
 */
export function fallbackSuggestions(occasion: string, seen: readonly string[] = []): Message[] {
  const key = occasion.trim().replace(/\s+/g, " ").toLowerCase();
  const own = FALLBACK_BY_OCCASION[key];
  const pool = [
    ...(own ? withIds(key.replaceAll(" ", "-"), own) : []),
    ...withIds("generic", GENERIC_FALLBACK),
  ];
  const unseen = pool.filter((message) => !seen.includes(message.id));
  const alreadySeen = pool.filter((message) => seen.includes(message.id));
  return [...unseen, ...alreadySeen].slice(0, 3);
}

import type { Category, OccasionKey } from "@gift/contracts";
import type { Message, Occasion } from "./suggestion.js";

const FALLBACK_COUNT = 3;

/** Relationship is ignored, so every message must suit a colleague as well as a parent (SPEC §8). */
export const FALLBACK_CATALOG: Record<Category, readonly Message[]> = {
  birthday: [
    "Happy birthday! I hope your day is full of joy and your year is full of good things.",
    "Wishing you a wonderful birthday and a year worth celebrating.",
    "Happy birthday! Here is a little something to make your day even brighter.",
    "Another year, another reason to celebrate you. Have a fantastic birthday!",
    "Sending warm birthday wishes your way. May this year be your best one yet.",
    "Happy birthday! Treat yourself to something you love.",
  ],
  wedding: [
    "Congratulations on your wedding! Wishing you both a lifetime of love and happiness.",
    "May your life together be filled with laughter, kindness and love.",
    "Here's to the two of you and the beautiful journey ahead. Congratulations!",
    "Wishing you a joyful wedding day and many happy years together.",
    "Congratulations! May your love grow stronger with every year.",
    "A little something to help you start your next chapter together. Best wishes to you both!",
  ],
  thank_you: [
    "Thank you so much. Your kindness means more than you know.",
    "Just a small token to say how much I appreciate you.",
    "I'm truly grateful for all you've done. Thank you!",
    "Thank you for your generosity and support. It made a real difference.",
    "With sincere thanks and warm wishes.",
    "You went above and beyond, and I wanted to say thank you.",
  ],
  graduation: [
    "Congratulations on your graduation! Your hard work has truly paid off.",
    "So proud of what you've achieved. Wishing you every success in what comes next.",
    "You did it! May this be the first of many great milestones.",
    "Congratulations, graduate! The future is lucky to have you.",
    "Here's to your achievement and all the opportunities ahead.",
    "Well done on reaching this milestone. Wishing you a bright future.",
  ],
  new_baby: [
    "Congratulations on your new arrival! Wishing your family lots of love and joy.",
    "Welcome to the little one! May your home be filled with sweet moments.",
    "So happy for you and your growing family. Congratulations!",
    "Wishing you precious days, restful nights and endless cuddles.",
    "A little something for the newest member of your family. Warmest congratulations!",
    "Congratulations! May your baby bring you happiness every single day.",
  ],
  get_well: [
    "Wishing you a smooth recovery and brighter days ahead.",
    "Thinking of you and hoping you feel better soon.",
    "Take all the time you need to rest and heal. You're in my thoughts.",
    "Sending you strength and warm wishes for a speedy recovery.",
    "I hope each day brings you a little more comfort and energy.",
    "Get well soon. A small something to lift your spirits while you rest.",
  ],
  sympathy: [
    "I'm so sorry for your loss. You are in my thoughts.",
    "With heartfelt sympathy during this difficult time.",
    "Thinking of you and wishing you comfort and peace.",
    "Please know that I'm here for you. My deepest condolences.",
    "May you find strength in the support of those who care about you.",
    "Holding you in my thoughts and sending my sincere sympathy.",
  ],
  general: [
    "A little something for you, with warm wishes.",
    "Thinking of you and sending my very best.",
    "I hope this small gift shows how much I care.",
    "With kind thoughts and best wishes, today and always.",
    "This is for you, to use however suits you best.",
    "Just a small gesture to let you know you're in my thoughts.",
  ],
};

/** Written in the normalized form produced by `normalizeForMatch`. */
const ALIASES: Record<OccasionKey, readonly string[]> = {
  birthday: ["birthday", "bday", "b day", "birthday party", "happy birthday"],
  wedding: ["wedding", "weddings", "marriage", "wedding day", "getting married"],
  thank_you: ["thank you", "thankyou", "thanks", "thank you note", "appreciation", "gratitude"],
  graduation: ["graduation", "grad", "graduation day", "graduating"],
  new_baby: ["new baby", "baby", "baby shower", "newborn", "birth"],
  get_well: ["get well", "get well soon", "feel better", "recovery", "illness"],
  sympathy: [
    "sympathy",
    "condolence",
    "condolences",
    "loss",
    "funeral",
    "bereavement",
    "with sympathy",
  ],
};

const CATEGORY_BY_ALIAS = new Map<string, Category>(
  (Object.entries(ALIASES) as [OccasionKey, readonly string[]][]).flatMap(([key, aliases]) =>
    aliases.map((alias) => [alias, key] as const),
  ),
);

function normalizeForMatch(occasion: Occasion): string {
  return (
    occasion
      .toLowerCase()
      // Apostrophes and periods join letters; other punctuation separates words.
      .replace(/['.]/g, "")
      .replace(/[^\p{L}\p{M}\p{Nd}]+/gu, " ")
      .trim()
  );
}

export function matchOccasion(occasion: Occasion): Category {
  return CATEGORY_BY_ALIAS.get(normalizeForMatch(occasion)) ?? "general";
}

export function getFallback(
  occasion: Occasion,
  /** Satisfied by the RandomSource port; the domain does not depend on the application layer. */
  random: { next(): number },
): { category: Category; suggestions: Message[] } {
  const category = matchOccasion(occasion);
  const rest = [...FALLBACK_CATALOG[category]];
  const suggestions: Message[] = [];
  while (suggestions.length < FALLBACK_COUNT && rest.length > 0) {
    suggestions.push(...rest.splice(Math.floor(random.next() * rest.length), 1));
  }
  return { category, suggestions };
}

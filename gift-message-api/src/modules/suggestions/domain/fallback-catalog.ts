import type { GiftRequest } from './gift-request.js';
import type { Tone } from './gift-request.types.js';

type Messages = Readonly<Record<Tone, readonly [string, string, string]>>;

const OCCASIONS = new Map<string, Messages>([
  [
    'birthday',
    {
      heartfelt: [
        "Happy birthday! I'm so grateful to have you in my life.",
        'Wishing you a year full of love, laughter and everything that makes you smile.',
        'Another year of you is a gift to everyone around you. Happy birthday!',
      ],
      formal: [
        'Wishing you a very happy birthday and a successful year ahead.',
        'Best wishes on your birthday. May the coming year bring you health and happiness.',
        'Warmest congratulations on your birthday and every good wish for the year ahead.',
      ],
      funny: [
        "Happy birthday! You're not getting older, you're just leveling up.",
        'Another year wiser, or at least another year of pretending. Happy birthday!',
        'Eat the cake and skip the candle count. Happy birthday!',
      ],
    },
  ],
  [
    'wedding',
    {
      heartfelt: [
        'Congratulations on your wedding! May your love keep growing every single day.',
        'Wishing you both a lifetime of love, patience and happy little moments.',
        "So happy to celebrate your love today. Here's to your forever together.",
      ],
      formal: [
        'Congratulations on your marriage. Wishing you both every happiness together.',
        'Warmest wishes on your wedding day and for a long, joyful life together.',
        'With best wishes for a happy marriage and many years of shared success.',
      ],
      funny: [
        'Congratulations! May your love be as endless as the wedding photos.',
        "Here's to a lifetime of love and arguing over the thermostat.",
        'You found someone to annoy for the rest of your life. Congratulations!',
      ],
    },
  ],
  [
    'thank you',
    {
      heartfelt: [
        'Thank you from the bottom of my heart. Your kindness means more than I can say.',
        "I'm so grateful for you. Thank you for everything you've done.",
        'Your generosity touched me deeply. Thank you, truly.',
      ],
      formal: [
        'Thank you sincerely for your kindness and support.',
        'Please accept my sincere thanks for your generosity and thoughtfulness.',
        'With grateful thanks for everything you have done.',
      ],
      funny: [
        'Thank you! I owe you one, or maybe two.',
        "You're the best. This card is my official, legally binding thank you.",
        "Thanks a million! I'd say a billion, but this card is small.",
      ],
    },
  ],
  [
    'graduation',
    {
      heartfelt: [
        "Congratulations, graduate! All your hard work has paid off, and I'm so proud of you.",
        'Your dedication brought you here. Wishing you a bright future ahead.',
        "So proud of everything you've achieved. The best is yet to come!",
      ],
      formal: [
        'Congratulations on your graduation and best wishes for your future endeavors.',
        'Warm congratulations on this well-deserved achievement.',
        'Congratulations on completing your studies. Wishing you continued success.',
      ],
      funny: [
        'Congratulations! You can finally stop pretending to read the syllabus.',
        'You did it! Now the real test begins: adulting.',
        'Congrats, graduate! Time to frame that diploma and hide the student loans.',
      ],
    },
  ],
  [
    'new baby',
    {
      heartfelt: [
        'Congratulations on your new arrival! Wishing your family endless love and joy.',
        'Welcome to the world, little one. You are already so loved.',
        'Wishing you all the sweet moments and cuddles a new baby brings.',
      ],
      formal: [
        'Congratulations on the birth of your baby. Wishing your family every happiness.',
        'Warmest congratulations on the arrival of your little one.',
        'Best wishes to your growing family on this joyful occasion.',
      ],
      funny: [
        'Congratulations! Sleep is overrated anyway.',
        'Welcome, tiny human! Your parents are in for the best adventure.',
        'Congrats on your new boss. The hours are long, but the cuddles are great.',
      ],
    },
  ],
  [
    'anniversary',
    {
      heartfelt: [
        'Happy anniversary! Your love is an inspiration to everyone around you.',
        'Celebrating the beautiful story you two have written together.',
        'Wishing you many more years of love, laughter and holding hands.',
      ],
      formal: [
        'Congratulations on your anniversary and best wishes for many more years together.',
        'Warmest wishes on reaching this special milestone together.',
        'With sincere congratulations on your anniversary.',
      ],
      funny: [
        'Happy anniversary! Still putting up with each other, how impressive.',
        'Another year together and nobody hid the remote for good. Happy anniversary!',
        "Happy anniversary! Love is sharing your fries, even when you don't want to.",
      ],
    },
  ],
]);

const GENERIC: Messages = {
  heartfelt: [
    'Thinking of you and wishing you all the best.',
    'Sending you love and warm wishes on this special occasion.',
    'You deserve every bit of happiness coming your way.',
  ],
  formal: [
    'With warm regards and best wishes.',
    'Wishing you every success and happiness.',
    'Please accept my sincere best wishes on this occasion.',
  ],
  funny: [
    'This card comes with good vibes and zero calories.',
    "I'd have gotten you a better card, but you're the real gift.",
    "Here's a card, because a hug wouldn't fit in the envelope.",
  ],
};

export function fallbackMessages(request: GiftRequest): string[] {
  const candidates = new Set([
    ...(OCCASIONS.get(request.occasion)?.[request.tone] ?? []),
    ...GENERIC[request.tone],
    // Other tones last: 9 generic messages outlast the 6 allowed exclusions.
    ...Object.values(GENERIC).flat(),
  ]);
  return [...candidates].filter((text) => !request.excludes(text)).slice(0, 3);
}

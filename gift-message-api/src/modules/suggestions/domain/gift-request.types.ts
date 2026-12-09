export const TONES = ['heartfelt', 'formal', 'funny'] as const;
export type Tone = (typeof TONES)[number];

export interface GiftRequestInput {
  occasion: string;
  relationship: string;
  tone: string;
  exclude: readonly string[];
}

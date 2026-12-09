export const OCCASIONS = [
  'birthday',
  'wedding_anniversary',
  'wedding',
  'graduation',
  'baby_shower',
  'thank_you',
  'get_well',
  'christmas',
  'mothers_day',
  'fathers_day',
  'retirement',
  'new_home',
] as const;
export type Occasion = (typeof OCCASIONS)[number];

// Gendered where Portuguese needs it to agree with the recipient.
export const RELATIONSHIPS = [
  'female_friend',
  'male_friend',
  'girlfriend',
  'boyfriend',
  'wife',
  'husband',
  'mother',
  'father',
  'sister',
  'brother',
  'grandmother',
  'grandfather',
  'coworker',
  'boss',
  'female_teacher',
  'male_teacher',
] as const;

export const TONES = ['heartfelt', 'formal', 'funny'] as const;
export type Tone = (typeof TONES)[number];

export interface GiftRequestInput {
  occasion: string;
  relationship: string;
  tone: string;
  exclude: readonly string[];
}

import type { Occasion, Relationship, Tone } from './contract';

type Option<T extends string> = { value: T; label: string };

export const OCCASIONS: readonly Option<Occasion>[] = [
  { value: 'birthday', label: 'Aniversário' },
  { value: 'wedding_anniversary', label: 'Aniversário de casamento' },
  { value: 'wedding', label: 'Casamento' },
  { value: 'graduation', label: 'Formatura' },
  { value: 'baby_shower', label: 'Chá de bebê' },
  { value: 'thank_you', label: 'Agradecimento' },
  { value: 'get_well', label: 'Melhoras' },
  { value: 'christmas', label: 'Natal' },
  { value: 'mothers_day', label: 'Dia das Mães' },
  { value: 'fathers_day', label: 'Dia dos Pais' },
  { value: 'retirement', label: 'Aposentadoria' },
  { value: 'new_home', label: 'Casa nova' },
];

export const RELATIONSHIPS: readonly Option<Relationship>[] = [
  { value: 'female_friend', label: 'Amiga' },
  { value: 'male_friend', label: 'Amigo' },
  { value: 'girlfriend', label: 'Namorada' },
  { value: 'boyfriend', label: 'Namorado' },
  { value: 'wife', label: 'Esposa' },
  { value: 'husband', label: 'Marido' },
  { value: 'mother', label: 'Mãe' },
  { value: 'father', label: 'Pai' },
  { value: 'sister', label: 'Irmã' },
  { value: 'brother', label: 'Irmão' },
  { value: 'grandmother', label: 'Avó' },
  { value: 'grandfather', label: 'Avô' },
  { value: 'coworker', label: 'Colega de trabalho' },
  { value: 'boss', label: 'Chefe' },
  { value: 'female_teacher', label: 'Professora' },
  { value: 'male_teacher', label: 'Professor' },
];

export const TONES: readonly Option<Tone>[] = [
  { value: 'heartfelt', label: 'Carinhoso' },
  { value: 'formal', label: 'Formal' },
  { value: 'funny', label: 'Divertido' },
];

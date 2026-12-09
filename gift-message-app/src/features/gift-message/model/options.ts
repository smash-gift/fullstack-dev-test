import type { Tone } from './contract';

export const OCCASIONS = [
  'Aniversário',
  'Aniversário de casamento',
  'Casamento',
  'Formatura',
  'Chá de bebê',
  'Agradecimento',
  'Melhoras',
  'Natal',
  'Dia das Mães',
  'Dia dos Pais',
  'Aposentadoria',
  'Casa nova',
];

export const RELATIONSHIPS = [
  'Amiga',
  'Amigo',
  'Namorada',
  'Namorado',
  'Esposa',
  'Marido',
  'Mãe',
  'Pai',
  'Irmã',
  'Irmão',
  'Avó',
  'Avô',
  'Colega de trabalho',
  'Chefe',
  'Professora',
  'Professor',
];

export const TONES: readonly { value: Tone; label: string }[] = [
  { value: 'heartfelt', label: 'Carinhoso' },
  { value: 'formal', label: 'Formal' },
  { value: 'funny', label: 'Divertido' },
];

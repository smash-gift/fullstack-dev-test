import type { OccasionKind } from '../../../domain/index.js';

// Written natively in Spanish (not translated from English). Neutral about the relationship and
// about the gender of sender and recipient; anniversary/wedding work for the couple or for
// guests, and holiday does not assume New Year. "other" is generic and never repeats user text.
export const ES_TEMPLATES: Record<OccasionKind, readonly string[]> = {
  birthday: [
    '¡Feliz cumpleaños! Que tengas un día lleno de alegría y un año lleno de cosas buenas.',
    '¡Felicidades en tu día! Te deseo salud, paz y mucha felicidad.',
    '¡Feliz cumpleaños! Que este nuevo año te traiga todo lo que deseas.',
  ],
  anniversary: [
    'Felicidades en esta fecha tan especial. ¡Que vengan muchos años de alegría!',
    'Celebrando con cariño esta fecha tan importante. ¡Muchas felicidades!',
    'Que este día traiga buenos recuerdos y que el futuro guarde aún más motivos para celebrar.',
  ],
  wedding: [
    '¡Felicidades por la boda! Mucha dicha y salud hoy y siempre.',
    '¡Qué día tan especial! Deseo una vida entera de amor, alegría y buenas sorpresas.',
    'Felicidades en este día tan importante. ¡Que la nueva etapa sea preciosa!',
  ],
  graduation: [
    '¡Felicidades por tu graduación! Todo tu esfuerzo ha valido la pena.',
    '¡Qué orgullo! Te deseo mucho éxito en esta nueva etapa.',
    'Enhorabuena por este gran logro. ¡El futuro te espera!',
  ],
  'new-baby': [
    '¡Felicidades por la llegada del bebé! Que la familia se llene de amor y alegría.',
    '¡Qué alegría la llegada del bebé! Mucha salud y felicidad para toda la familia.',
    '¡Qué noticia tan maravillosa! Les deseo mucha felicidad en esta nueva etapa.',
  ],
  'thank-you': [
    '¡Muchas gracias! Tu amabilidad significa mucho para mí.',
    'Mi más sincero agradecimiento por todo lo que hiciste. ¡Gracias de corazón!',
    '¡Gracias por todo! Realmente te lo agradezco.',
  ],
  congratulations: [
    '¡Felicidades! Este éxito es más que merecido.',
    '¡Qué buena noticia! Me alegro mucho por ti y te deseo lo mejor.',
    'Enhorabuena por este logro. ¡Te lo has ganado!',
  ],
  'get-well': [
    'Que te mejores pronto. Cuídate mucho y descansa.',
    'Pensando en ti y deseándote una pronta recuperación.',
    'Espero que te sientas mejor cada día. ¡Un abrazo grande!',
  ],
  holiday: [
    '¡Felices fiestas! Que esta época esté llena de paz, unión y alegría.',
    'Te deseo unas fiestas llenas de cariño y días de mucha paz.',
    '¡Felices fiestas! Que sea una época de descanso y buena compañía.',
  ],
  other: [
    'Pensando en ti y mandándote un abrazo muy cariñoso.',
    'Te deseo mucha alegría, salud y felicidad, hoy y siempre.',
    'Con cariño y mis mejores deseos. ¡Espero que esto te arranque una sonrisa!',
  ],
};

import type { OccasionKind } from '../../../domain/index.js';

// Written natively in Brazilian Portuguese (not translated from English). Neutral about the
// relationship and about the gender of sender and recipient (no "obrigado(a)"-style markers);
// anniversary/wedding work for the couple or for guests, and holiday does not assume New Year.
// "other" is generic and never repeats user-provided text.
export const PT_BR_TEMPLATES: Record<OccasionKind, readonly string[]> = {
  birthday: [
    'Parabéns! Que seu dia seja repleto de alegria e que o novo ano traga muitas conquistas.',
    'Feliz aniversário! Muita saúde, paz e felicidade hoje e sempre.',
    'Parabéns pelo seu dia! Que a vida continue te presenteando com coisas boas.',
  ],
  anniversary: [
    'Parabéns por esta data tão especial! Que venham muitos anos de alegria.',
    'Celebrando com carinho esta data tão importante. Muitas felicidades!',
    'Que este dia traga boas lembranças e que o futuro guarde ainda mais motivos para comemorar.',
  ],
  wedding: [
    'Parabéns pelo casamento! Muita felicidade e saúde hoje e sempre.',
    'Que dia especial! Desejo uma vida inteira de amor, alegria e boas surpresas.',
    'Felicidades neste dia tão importante. Que a nova etapa seja linda!',
  ],
  graduation: [
    'Parabéns pela formatura! Todo o seu esforço valeu a pena.',
    'Que orgulho! Desejo muito sucesso nessa nova fase da sua vida.',
    'Parabéns pela conquista! O futuro te espera de braços abertos.',
  ],
  'new-baby': [
    'Parabéns pela chegada do bebê! Que a família seja cheia de amor e alegria.',
    'Que alegria a chegada do bebê! Muita saúde e felicidade para toda a família.',
    'Que notícia maravilhosa! Desejo muito carinho e momentos especiais à família.',
  ],
  'thank-you': [
    'Gratidão por tudo! Sua gentileza significa muito para mim.',
    'Minha gratidão por tudo o que você fez. Isso significa muito para mim!',
    'Agradeço de coração por tudo! Você faz toda a diferença.',
  ],
  congratulations: [
    'Parabéns! Você merece cada pedacinho dessa conquista.',
    'Que notícia boa! Fico muito feliz por você e desejo tudo de melhor.',
    'Parabéns pelo resultado! Foi um esforço mais do que merecido.',
  ],
  'get-well': [
    'Melhoras! Desejo uma recuperação rápida e tranquila. Se cuide!',
    'Pensando em você e torcendo para que tudo melhore logo. Fique bem!',
    'Que você se recupere bem rápido. Descanse e cuide de você.',
  ],
  holiday: [
    'Boas festas! Que esta época seja cheia de paz, união e alegria.',
    'Desejo a você momentos de muito carinho e dias cheios de paz.',
    'Boas festas! Que seja uma época de descanso e boas companhias.',
  ],
  other: [
    'Pensando em você e mandando um abraço bem carinhoso.',
    'Desejo a você muita alegria, saúde e felicidade, hoje e sempre.',
    'Com carinho e os melhores votos. Espero que isto traga um sorriso ao seu rosto!',
  ],
};

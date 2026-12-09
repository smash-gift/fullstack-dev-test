import type { GiftRequest } from './gift-request.js';
import type { Occasion, Tone } from './gift-request.types.js';

type Messages = Readonly<Record<Tone, readonly [string, string, string]>>;

// Neither the sender's nor the recipient's gender is known here, so no word
// agrees with either. Free text occasions get the generic set.
const OCCASIONS = new Map<string, Messages>(
  Object.entries({
    birthday: {
      heartfelt: [
        'Feliz aniversário! Ter você na minha vida é um presente.',
        'Que seu novo ano seja cheio de amor, risadas e tudo o que faz você sorrir.',
        'Mais um ano da sua companhia é um presente para todos ao seu redor. Feliz aniversário!',
      ],
      formal: [
        'Feliz aniversário! Desejo a você um novo ano de muito sucesso.',
        'Meus votos de feliz aniversário. Que o próximo ano traga saúde e felicidade.',
        'Meus sinceros parabéns pelo seu aniversário e os melhores votos para o ano que começa.',
      ],
      funny: [
        'Feliz aniversário! Você não está envelhecendo, só subindo de nível.',
        'Mais um ano de sabedoria, ou pelo menos de fingir que tem. Feliz aniversário!',
        'Coma o bolo e esqueça de contar as velas. Feliz aniversário!',
      ],
    },
    wedding: {
      heartfelt: [
        'Parabéns pelo casamento! Que o amor de vocês cresça a cada dia.',
        'Desejo a vocês uma vida inteira de amor, paciência e pequenos momentos felizes.',
        'Que alegria celebrar o amor de vocês hoje. Um brinde ao para sempre de vocês!',
      ],
      formal: [
        'Parabéns pelo casamento. Desejo a vocês toda a felicidade.',
        'Os melhores votos neste dia especial e para uma longa vida a dois.',
        'Votos de um casamento feliz e de muitos anos de conquistas compartilhadas.',
      ],
      funny: [
        'Parabéns! Que o amor de vocês seja tão infinito quanto as fotos do casamento.',
        'Um brinde a uma vida de amor e de discussões sobre o ar-condicionado.',
        'Vocês acharam alguém para implicar pelo resto da vida. Parabéns!',
      ],
    },
    thank_you: {
      heartfelt: [
        'Agradeço de todo o coração. Sua gentileza significa mais do que consigo dizer.',
        'Minha gratidão por tudo o que você fez não cabe neste cartão.',
        'Sua generosidade me tocou profundamente. Agradeço de verdade.',
      ],
      formal: [
        'Agradeço sinceramente por sua gentileza e apoio.',
        'Receba meus sinceros agradecimentos por sua generosidade e atenção.',
        'Com gratidão por tudo o que você fez.',
      ],
      funny: [
        'Valeu! Fico te devendo uma, ou talvez duas.',
        'Você é demais. Este cartão é meu agradecimento oficial, com firma reconhecida.',
        'Agradeço um milhão de vezes! Seria um bilhão, mas o cartão é pequeno.',
      ],
    },
    graduation: {
      heartfelt: [
        'Parabéns pela formatura! Todo o seu esforço valeu a pena, e tenho muito orgulho de você.',
        'Sua dedicação trouxe você até aqui. Desejo um futuro brilhante pela frente.',
        'Tenho muito orgulho de tudo o que você conquistou. O melhor ainda está por vir!',
      ],
      formal: [
        'Parabéns pela formatura e votos de sucesso em seus próximos projetos.',
        'Meus calorosos parabéns por esta conquista tão merecida.',
        'Parabéns pela conclusão dos estudos. Desejo a você sucesso contínuo.',
      ],
      funny: [
        'Parabéns! Agora você pode parar de fingir que leu a ementa.',
        'Você conseguiu! Agora começa a prova de verdade: a vida adulta.',
        'Parabéns pela formatura! Hora de emoldurar o diploma e esquecer as provas.',
      ],
    },
    baby_shower: {
      heartfelt: [
        'Que este bebê chegue cercado de amor e encha a família de alegria.',
        'Desejo a vocês todos os momentos doces e os abraços que um bebê traz.',
        'Um pequeno coração já é muito amado antes mesmo de chegar.',
      ],
      formal: [
        'Parabéns pela chegada do bebê. Desejo à família toda a felicidade.',
        'Meus calorosos parabéns por esta nova fase da família.',
        'Os melhores votos para a família que cresce neste momento tão feliz.',
      ],
      funny: [
        'Parabéns! Dormir é superestimado mesmo.',
        'Um serzinho está chegando para mandar na casa. Boa sorte!',
        'Parabéns! O expediente com um bebê é longo, mas os abraços compensam.',
      ],
    },
    wedding_anniversary: {
      heartfelt: [
        'Feliz aniversário de casamento! O amor de vocês inspira todos ao redor.',
        'Celebrando a linda história que vocês escrevem juntos.',
        'Desejo a vocês muitos outros anos de amor, risadas e mãos dadas.',
      ],
      formal: [
        'Parabéns pelo aniversário de casamento e votos de muitos anos juntos.',
        'Os melhores votos por este marco tão especial.',
        'Meus sinceros parabéns pelo aniversário de casamento.',
      ],
      funny: [
        'Feliz aniversário de casamento! Ainda se aguentando, que impressionante.',
        'Mais um ano juntos e ninguém escondeu o controle remoto para sempre. Parabéns!',
        'Feliz aniversário de casamento! Amor é dividir a batata frita, mesmo sem vontade.',
      ],
    },
  } satisfies Partial<Record<Occasion, Messages>>),
);

const GENERIC: Messages = {
  heartfelt: [
    'Pensando em você e desejando tudo de melhor.',
    'Enviando carinho e bons votos nesta ocasião especial.',
    'Você merece toda a felicidade que vier pela frente.',
  ],
  formal: [
    'Com os melhores cumprimentos e votos de felicidade.',
    'Desejo a você muito sucesso e felicidade.',
    'Receba meus sinceros votos nesta ocasião.',
  ],
  funny: [
    'Este cartão vem com boas energias e zero calorias.',
    'Eu daria um cartão melhor, mas o presente de verdade é você.',
    'Aqui vai um cartão, porque um abraço não cabia no envelope.',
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

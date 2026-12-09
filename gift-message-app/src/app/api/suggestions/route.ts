// Temporary (T09): fixed suggestions until T10 proxies the request to the function.
const SUGGESTIONS = [
  'Feliz aniversário! Que venha mais um ano de risadas, aventuras e boas companhias.',
  'Desejo um dia tão alegre e gentil quanto você. Aproveite cada momento!',
  'Mais um ano de sabedoria e ainda a melhor amizade que alguém pode ter. Parabéns!',
];

export function POST() {
  return Response.json({
    requestId: crypto.randomUUID(),
    source: 'llm',
    suggestions: SUGGESTIONS.map((text, index) => ({
      id: String(index + 1),
      text,
    })),
  });
}

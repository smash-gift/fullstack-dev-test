/** The three messages the mock OpenAI server writes for an occasion and a relationship. */
export function mockSuggestions(occasion: string, relationship: string): string[] {
  return [
    `Test message one for ${occasion} and ${relationship}.`,
    `Test message two for ${occasion} and ${relationship}.`,
    `Test message three for ${occasion} and ${relationship}.`,
  ];
}

import type { SuggestionRequest } from '../types';

export interface LlmClient {
  generateSuggestions(input: SuggestionRequest): Promise<string[]>;
}

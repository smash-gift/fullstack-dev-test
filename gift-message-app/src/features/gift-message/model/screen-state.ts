import type { Suggestion } from './contract';

export type ScreenError = { message: string; canRetry: boolean };

export type ScreenState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; suggestions: Suggestion[] }
  | { status: 'fallback'; suggestions: Suggestion[] }
  | ({ status: 'error' } & ScreenError);

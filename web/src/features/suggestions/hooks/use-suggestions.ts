'use client';

import { useEffect, useRef, useState } from 'react';
import { requestSuggestions } from '../api';
import type { SuggestionsInput, SuggestionsResult } from '../types';
import { isSessionLost, suggestionsErrorMessage } from '../error-copy';

export type SessionLostReason = 'UNAUTHORIZED' | 'FORBIDDEN';

export interface UseSuggestionsOptions {
  /** The session ended (401) or is for another workspace (403); the container sends the user to sign-in. */
  onSessionLost: (reason: SessionLostReason) => void;
}

type State =
  | { status: 'idle' }
  // `previous` keeps the old list on screen while regenerating, so focus stays on the button.
  | { status: 'loading'; previous: SuggestionsResult | null }
  | { status: 'success'; result: SuggestionsResult }
  | { status: 'error'; message: string };

export function useSuggestions({ onSessionLost }: UseSuggestionsOptions) {
  const [state, setState] = useState<State>({ status: 'idle' });
  const lastInput = useRef<SuggestionsInput | null>(null);
  const lastResult = useRef<SuggestionsResult | null>(null);
  // A ref, not `state`: two calls in the same tick would both see the stale idle state.
  const inFlight = useRef(false);
  // Identifies the current request; a response whose token is outdated is dropped.
  const token = useRef(0);
  const controller = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      // Unmounted (e.g. the signed-in view was replaced): cancel and ignore the late answer.
      token.current += 1;
      controller.current?.abort();
    },
    [],
  );

  async function run(input: SuggestionsInput, regenerate: boolean): Promise<void> {
    if (inFlight.current) return;
    inFlight.current = true;
    lastInput.current = input;
    token.current += 1;
    const mine = token.current;
    const abort = new AbortController();
    controller.current = abort;
    setState({ status: 'loading', previous: lastResult.current });
    try {
      const result = await requestSuggestions(input, regenerate, abort.signal);
      if (mine !== token.current) return;
      lastResult.current = result;
      setState({ status: 'success', result });
    } catch (caught) {
      if (mine !== token.current || abort.signal.aborted) return;
      lastResult.current = null;
      setState({ status: 'error', message: suggestionsErrorMessage(caught) });
      if (isSessionLost(caught)) onSessionLost(caught.code as SessionLostReason);
    } finally {
      if (mine === token.current) inFlight.current = false;
    }
  }

  return {
    status: state.status,
    result:
      state.status === 'success'
        ? state.result
        : state.status === 'loading'
          ? state.previous
          : null,
    errorMessage: state.status === 'error' ? state.message : null,
    submit: (input: SuggestionsInput): Promise<void> => run(input, false),
    /** Same input as the last submit, asking for different options. */
    regenerate: (): Promise<void> => {
      const input = lastInput.current;
      return input === null ? Promise.resolve() : run(input, true);
    },
  };
}

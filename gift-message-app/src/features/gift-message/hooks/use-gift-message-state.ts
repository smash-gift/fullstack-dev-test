import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { SuggestionRequest } from '@/features/gift-message/model/contract';
import type { ScreenState } from '@/features/gift-message/model/screen-state';
import {
  buildSuggestionRequest,
  type SuggestionFormValues,
  suggestionFormSchema,
} from '@/features/gift-message/use-cases/build-suggestion-request';
import { mapApiError } from '@/features/gift-message/use-cases/map-api-error';
import { useGiftSuggestionsMutation } from './use-gift-suggestions-mutation';

type SuggestionsMutation = ReturnType<typeof useGiftSuggestionsMutation>;

const DEFAULT_VALUES: SuggestionFormValues = {
  occasion: '',
  relationship: '',
  tone: 'heartfelt',
};

export function useGiftMessageState() {
  const form = useForm({
    resolver: zodResolver(suggestionFormSchema),
    defaultValues: DEFAULT_VALUES,
  });
  const mutation = useGiftSuggestionsMutation();

  const submit = form.handleSubmit((values) => {
    mutation.mutate(buildSuggestionRequest(values, []));
  });

  const requestDifferentOnes = form.handleSubmit((values) => {
    const fresh = buildSuggestionRequest(values, []);
    const last = mutation.variables;
    // Exclusions belong to one set of inputs: after any edit, start over.
    if (!last || !sameInputs(fresh, last)) {
      mutation.mutate(fresh);
      return;
    }
    const shown = mutation.data?.suggestions.map(({ text }) => text) ?? [];
    mutation.mutate(
      buildSuggestionRequest(values, [...last.exclude, ...shown]),
    );
  });

  const retry = () => {
    if (mutation.variables) mutation.mutate(mutation.variables);
  };

  return {
    form,
    state: toScreenState(mutation),
    submit,
    retry,
    requestDifferentOnes,
    copyToClipboard,
  };
}

export type GiftMessageState = ReturnType<typeof useGiftMessageState>;

function toScreenState(mutation: SuggestionsMutation): ScreenState {
  switch (mutation.status) {
    case 'idle':
      return { status: 'idle' };
    case 'pending':
      return { status: 'loading' };
    case 'error':
      return { status: 'error', ...mapApiError(mutation.error) };
    case 'success':
      return {
        status: mutation.data.source === 'fallback' ? 'fallback' : 'success',
        suggestions: mutation.data.suggestions,
      };
  }
}

function sameInputs(a: SuggestionRequest, b: SuggestionRequest): boolean {
  return (
    a.occasion === b.occasion &&
    a.relationship === b.relationship &&
    a.tone === b.tone
  );
}

async function copyToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success('Mensagem copiada');
  } catch {
    // The Clipboard API exists only on HTTPS and localhost.
    toast.error('Não foi possível copiar. Selecione o texto e copie.');
  }
}

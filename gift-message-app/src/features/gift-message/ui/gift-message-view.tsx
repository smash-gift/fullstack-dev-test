import { RefreshCwIcon } from 'lucide-react';
import type { Ref } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import type { GiftMessageState } from '@/features/gift-message/hooks/use-gift-message-state';
import type { ScreenState } from '@/features/gift-message/model/screen-state';
import { ErrorState } from './error-state';
import { FallbackNotice } from './fallback-notice';
import { LoadingState } from './loading-state';
import { SuggestionForm } from './suggestion-form';
import { SuggestionList } from './suggestion-list';

type GiftMessageViewProps = GiftMessageState & {
  resultsRef: Ref<HTMLElement>;
};

export function GiftMessageView({
  form,
  state,
  submit,
  retry,
  requestDifferentOnes,
  copyToClipboard,
  resultsRef,
}: GiftMessageViewProps) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 px-4 py-8 sm:py-12">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Mensagem para presente</h1>
        <p className="text-muted-foreground">
          Escolha a ocasião e para quem é o presente, e receba algumas mensagens
          curtas para o cartão.
        </p>
      </header>
      <Card>
        <CardContent>
          <SuggestionForm
            form={form}
            onSubmit={submit}
            isLoading={state.status === 'loading'}
          />
        </CardContent>
      </Card>
      <section
        ref={resultsRef}
        tabIndex={-1}
        aria-live="polite"
        aria-label="Sugestões"
        className="flex flex-col gap-3 outline-none"
      >
        <Results
          state={state}
          onRetry={retry}
          onDifferentOnes={requestDifferentOnes}
          onCopy={copyToClipboard}
        />
      </section>
    </main>
  );
}

type ResultsProps = {
  state: ScreenState;
  onRetry: () => void;
  onDifferentOnes: () => void;
  onCopy: (text: string) => void;
};

function Results({ state, onRetry, onDifferentOnes, onCopy }: ResultsProps) {
  switch (state.status) {
    case 'idle':
      return null;
    case 'loading':
      return <LoadingState />;
    case 'error':
      return (
        <ErrorState
          message={state.message}
          onRetry={state.canRetry ? onRetry : undefined}
        />
      );
    case 'fallback':
      return (
        <>
          <FallbackNotice onRetry={onRetry} />
          <SuggestionList suggestions={state.suggestions} onCopy={onCopy} />
        </>
      );
    case 'success':
      return (
        <>
          <SuggestionList suggestions={state.suggestions} onCopy={onCopy} />
          <Button
            variant="outline"
            className="h-11 w-full"
            onClick={onDifferentOnes}
          >
            <RefreshCwIcon />
            Gerar outras
          </Button>
        </>
      );
  }
}

import { GiftMessageApiError } from '@/features/gift-message/api/gift-message-api-error';
import type { ScreenError } from '@/features/gift-message/model/screen-state';

const UNAVAILABLE: ScreenError = {
  message: 'O serviço está indisponível agora. Tente de novo em instantes.',
  canRetry: true,
};

const UNEXPECTED: ScreenError = {
  message: 'Algo deu errado do nosso lado. Tente de novo.',
  canRetry: true,
};

// Network failures and token errors reach here as plain errors.
export function mapApiError(error: unknown): ScreenError {
  if (!(error instanceof GiftMessageApiError)) return UNAVAILABLE;
  switch (error.code) {
    case 'INVALID_INPUT':
      return {
        message: 'Confira a ocasião e o relacionamento e tente de novo.',
        canRetry: false,
      };
    case 'UNAUTHENTICATED':
      return {
        message: 'Não conseguimos verificar sua sessão. Tente de novo.',
        canRetry: true,
      };
    case 'RATE_LIMITED':
      return {
        message: `Muitas solicitações. Tente de novo ${waitTime(error.retryAfterSeconds)}.`,
        canRetry: true,
      };
    case 'INTERNAL_ERROR':
      return error.status === 502 ? UNAVAILABLE : UNEXPECTED;
  }
}

function waitTime(seconds: number | undefined): string {
  if (!seconds) return 'em instantes';
  return `em ${seconds} segundo${seconds === 1 ? '' : 's'}`;
}

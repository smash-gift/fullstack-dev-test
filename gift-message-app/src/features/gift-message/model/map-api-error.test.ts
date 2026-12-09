import { describe, expect, it } from 'vitest';
import { GiftMessageApiError } from '@/features/gift-message/api/gift-message-api-error';
import { mapApiError } from './map-api-error';

const UNAVAILABLE = {
  message: 'O serviço está indisponível agora. Tente de novo em instantes.',
  canRetry: true,
};

describe('mapApiError', () => {
  it.each([
    ['a network failure', new TypeError('Failed to fetch'), UNAVAILABLE],
    [
      'a 400',
      new GiftMessageApiError(400, 'INVALID_INPUT'),
      {
        message: 'Confira a ocasião e o relacionamento e tente de novo.',
        canRetry: false,
      },
    ],
    [
      'a 401 left after the token renewal',
      new GiftMessageApiError(401, 'UNAUTHENTICATED'),
      {
        message: 'Não conseguimos verificar sua sessão. Tente de novo.',
        canRetry: true,
      },
    ],
    [
      'a 500 from the API',
      new GiftMessageApiError(500, 'INTERNAL_ERROR'),
      {
        message: 'Algo deu errado do nosso lado. Tente de novo.',
        canRetry: true,
      },
    ],
    [
      'a 502 from the Route Handler',
      new GiftMessageApiError(502, 'INTERNAL_ERROR'),
      UNAVAILABLE,
    ],
  ])('maps %s', (_, error, expected) => {
    expect(mapApiError(error)).toEqual(expected);
  });

  it.each([
    [30, 'Muitas solicitações. Tente de novo em 30 segundos.'],
    [1, 'Muitas solicitações. Tente de novo em 1 segundo.'],
    [undefined, 'Muitas solicitações. Tente de novo em instantes.'],
  ])(
    'tells how long to wait after a 429 (Retry-After %s)',
    (seconds, message) => {
      const error = new GiftMessageApiError(429, 'RATE_LIMITED', seconds);

      expect(mapApiError(error)).toEqual({ message, canRetry: true });
    },
  );
});

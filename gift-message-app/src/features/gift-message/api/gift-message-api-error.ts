import type { ApiErrorCode } from '@/features/gift-message/model/contract';

export class GiftMessageApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    readonly retryAfterSeconds?: number,
  ) {
    super(`Suggestions request failed: ${status} ${code}`);
    this.name = 'GiftMessageApiError';
  }
}

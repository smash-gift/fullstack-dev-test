'use client';

import { useEffect, useRef } from 'react';
import { useGiftMessageState } from '@/features/gift-message/hooks/use-gift-message-state';
import { GiftMessageView } from './gift-message-view';

export function GiftMessageContainer() {
  const giftMessage = useGiftMessageState();
  const resultsRef = useRef<HTMLElement>(null);
  const { status } = giftMessage.state;

  // Brings keyboard and screen reader users to the new messages.
  useEffect(() => {
    if (status === 'success' || status === 'fallback') {
      resultsRef.current?.focus();
    }
  }, [status]);

  return <GiftMessageView {...giftMessage} resultsRef={resultsRef} />;
}

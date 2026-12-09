'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

// Retries belong to the API, which retries the LLM within its time budget.
const createQueryClient = () =>
  new QueryClient({ defaultOptions: { mutations: { retry: 0 } } });

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(createQueryClient);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

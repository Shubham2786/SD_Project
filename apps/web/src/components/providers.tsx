'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactNode, useEffect, useState } from 'react';
import { ToastProvider } from '@/components/ui/toast';
import { useUiStore } from '@/store/ui-store';

export function Providers({ children }: { children: ReactNode }) {
  const hydrateFromStorage = useUiStore((s) => s.hydrateFromStorage);

  useEffect(() => {
    hydrateFromStorage();
  }, [hydrateFromStorage]);

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 1,
            refetchOnWindowFocus: true,
          },
        },
      }),
  );

  const providerChildren =
    children as unknown as React.ComponentProps<typeof QueryClientProvider>['children'];

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>{providerChildren}</ToastProvider>
    </QueryClientProvider>
  );
}

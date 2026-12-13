import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { useMobileLangStore } from '../src/i18n';

export default function RootLayout() {
  const [queryClient] = useState(() => new QueryClient());
  const hydrate = useMobileLangStore((s) => s.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  return (
    <QueryClientProvider client={queryClient}>
      <Stack screenOptions={{ headerShown: true, title: 'Smart Ambulance Sim' }} />
    </QueryClientProvider>
  );
}

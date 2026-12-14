import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import * as React from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { HelmetProvider } from 'react-helmet-async';

import { MainErrorFallback } from '@/components/errors/main';
import { Button } from '@/components/ui/button';
import { Notifications } from '@/components/ui/notifications';
import { Spinner } from '@/components/ui/spinner';
import { AuthLoader, useUser } from '@/lib/auth';
import { queryConfig } from '@/lib/react-query';

type AppProviderProps = {
  children: React.ReactNode;
};

const LoadingScreen = () => (
  <div className="flex h-screen w-screen items-center justify-center">
    <Spinner size="xl" />
  </div>
);

/**
 * A remembered email could not be checked, most likely because the API is
 * unreachable. Everything else waits for the profile, so offer a retry.
 */
const AuthErrorFallback = () => {
  const { refetch, isFetching } = useUser();

  return (
    <div
      role="alert"
      className="flex h-screen w-screen flex-col items-center justify-center gap-4 px-4 text-center"
    >
      <h1 className="text-lg font-semibold text-gray-900">
        We could not load your account
      </h1>
      <p className="max-w-md text-sm text-gray-600">
        The server did not answer. Check that the API is running, then try
        again.
      </p>
      <Button onClick={() => refetch()} isLoading={isFetching}>
        Try again
      </Button>
    </div>
  );
};

export const AppProvider = ({ children }: AppProviderProps) => {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: queryConfig,
      }),
  );

  return (
    <React.Suspense fallback={<LoadingScreen />}>
      <ErrorBoundary FallbackComponent={MainErrorFallback}>
        <HelmetProvider>
          <QueryClientProvider client={queryClient}>
            {import.meta.env.DEV && <ReactQueryDevtools />}
            <Notifications />
            <AuthLoader
              renderLoading={() => <LoadingScreen />}
              renderError={() => <AuthErrorFallback />}
            >
              {children}
            </AuthLoader>
          </QueryClientProvider>
        </HelmetProvider>
      </ErrorBoundary>
    </React.Suspense>
  );
};

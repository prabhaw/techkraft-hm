import { QueryClient, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';

import { Spinner } from '@/components/ui/spinner';
import { paths } from '@/config/paths';

const convert = (queryClient: QueryClient) => (m: any) => {
  const { clientLoader, clientAction, default: Component, ...rest } = m;
  return {
    ...rest,
    loader: clientLoader?.(queryClient),
    action: clientAction?.(queryClient),
    Component,
  };
};

export const createAppRouter = (queryClient: QueryClient) =>
  createBrowserRouter([
    {
      // The routes load on demand, so the first visit has a moment to cover.
      hydrateFallbackElement: (
        <div className="flex h-screen w-screen items-center justify-center">
          <Spinner size="xl" />
        </div>
      ),
      children: [
        {
          index: true,
          lazy: () => import('./routes/landing').then(convert(queryClient)),
        },
        {
          path: paths.concert.path,
          lazy: () => import('./routes/concert').then(convert(queryClient)),
        },
        {
          path: paths.tickets.path,
          lazy: () => import('./routes/tickets').then(convert(queryClient)),
        },
        {
          path: paths.users.path,
          lazy: () => import('./routes/users').then(convert(queryClient)),
        },
        {
          path: paths.auth.login.path,
          lazy: () => import('./routes/auth/login').then(convert(queryClient)),
        },
        {
          path: paths.auth.register.path,
          lazy: () =>
            import('./routes/auth/register').then(convert(queryClient)),
        },
        {
          path: '*',
          lazy: () => import('./routes/not-found').then(convert(queryClient)),
        },
      ],
    },
  ]);

export const AppRouter = () => {
  const queryClient = useQueryClient();

  const router = useMemo(() => createAppRouter(queryClient), [queryClient]);

  return <RouterProvider router={router} />;
};

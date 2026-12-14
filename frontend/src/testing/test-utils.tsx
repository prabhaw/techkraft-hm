import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  render as rtlRender,
  RenderOptions,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nanoid } from 'nanoid';
import * as React from 'react';
import { HelmetProvider } from 'react-helmet-async';
import { MemoryRouter } from 'react-router';

import { Notifications } from '@/components/ui/notifications';
import { setAuthEmail } from '@/lib/auth-email';
import { queryConfig } from '@/lib/react-query';
import type { Concert, UserProfile } from '@/shared/api/types.gen';

import { db } from './mocks/db';

export const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      ...queryConfig,
      queries: { ...queryConfig.queries, retry: false },
    },
  });

const Providers = ({ children }: { children: React.ReactNode }) => {
  const [queryClient] = React.useState(createTestQueryClient);

  return (
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Notifications />
          {children}
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>
  );
};

/** Renders a component with the providers the app runs inside. */
export const render = (
  ui: React.ReactElement,
  options: Omit<RenderOptions, 'wrapper'> = {},
) => rtlRender(ui, { wrapper: Providers, ...options });

/**
 * Renders a piece of the app. Pass a `user` to start signed in as them; their
 * email is remembered the same way the app remembers it.
 */
export const renderApp = async (
  ui: React.ReactElement,
  {
    user,
    ...options
  }: Omit<RenderOptions, 'wrapper'> & { user?: UserProfile | null } = {},
) => {
  if (user) {
    setAuthEmail(user.email);
  }

  return { ...render(ui, options), user };
};

export const createUser = async (
  overrides: Partial<UserProfile> = {},
): Promise<UserProfile> =>
  db.addUser({
    id: nanoid(),
    firstName: 'Test',
    lastName: null,
    email: `${nanoid()}@example.com`,
    walletBalance: 0,
    ...overrides,
  });

export const createConcert = async (
  overrides: Partial<Pick<Concert, 'name' | 'start' | 'currentActive'>> = {},
): Promise<Concert> =>
  db.addConcert({ name: `Concert ${nanoid(6)}`, ...overrides });

export { db, rtlRender, screen, userEvent, waitFor, within };

import { queryOptions, useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { toApiError } from '@/lib/api-error';
import { QueryConfig } from '@/lib/react-query';
import { emailSchema } from '@/lib/schemas';
import { getMyTickets } from '@/shared/api/sdk.gen';
import type { Ticket } from '@/shared/api/types.gen';

export const ticketsEmailInputSchema = z.object({
  email: emailSchema,
});

export type TicketsEmailInput = z.infer<typeof ticketsEmailInputSchema>;

type TicketsArgs = {
  email: string;
};

export const getTickets = async ({ email }: TicketsArgs): Promise<Ticket[]> => {
  const { data, error, response } = await getMyTickets({ query: { email } });

  if (!data?.data) {
    throw toApiError(error, response, 'Could not load the tickets');
  }

  return data.data;
};

export const getTicketsQueryOptions = ({ email }: TicketsArgs) => {
  return queryOptions({
    queryKey: ['my-tickets', email],
    queryFn: () => getTickets({ email }),
  });
};

type UseMyTicketsOptions = TicketsArgs & {
  queryConfig?: QueryConfig<typeof getTicketsQueryOptions>;
};

export const useMyTickets = ({ email, queryConfig }: UseMyTicketsOptions) => {
  return useQuery({
    ...getTicketsQueryOptions({ email }),
    ...queryConfig,
  });
};

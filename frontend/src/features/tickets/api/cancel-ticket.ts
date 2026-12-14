import { useMutation, useQueryClient } from '@tanstack/react-query';

import { toApiError } from '@/lib/api-error';
import { MutationConfig } from '@/lib/react-query';
import { cancelTicket } from '@/shared/api/sdk.gen';
import type { Ticket } from '@/shared/api/types.gen';

import { isTicket } from './ticket';

type CancelTicketArgs = {
  ticketId: string;
  /** Email of the user the ticket belongs to. */
  email: string;
};

export const cancelTicketById = async ({
  ticketId,
  email,
}: CancelTicketArgs): Promise<Ticket> => {
  const { data, error, response } = await cancelTicket({
    path: { id: ticketId },
    query: { email },
  });

  if (!data?.data || !isTicket(data.data)) {
    throw toApiError(error, response, 'Could not cancel the ticket');
  }

  return data.data;
};

type UseCancelTicketOptions = {
  mutationConfig?: MutationConfig<typeof cancelTicketById>;
};

export const useCancelTicket = ({
  mutationConfig,
}: UseCancelTicketOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      // The seat is free again and the price was refunded to the wallet.
      queryClient.invalidateQueries({ queryKey: ['my-tickets'] });
      queryClient.invalidateQueries({ queryKey: ['concert'] });
      queryClient.invalidateQueries({ queryKey: ['concerts'] });
      queryClient.invalidateQueries({ queryKey: ['concert-seats'] });
      queryClient.invalidateQueries({ queryKey: ['authenticated-user'] });
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: cancelTicketById,
  });
};

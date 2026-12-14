import { useMutation, useQueryClient } from '@tanstack/react-query';
import { nanoid } from 'nanoid';
import * as React from 'react';
import { z } from 'zod';

import { ApiError, toApiError } from '@/lib/api-error';
import { MutationConfig } from '@/lib/react-query';
import { emailSchema } from '@/lib/schemas';
import { bookTicket } from '@/shared/api/sdk.gen';
import type { Ticket } from '@/shared/api/types.gen';

import { isTicket } from './ticket';

/** The most seats the API books in one all-or-nothing request. */
export const MAX_SEATS_PER_BOOKING = 10;

export const bookTicketInputSchema = z.object({
  email: emailSchema,
  /** The show date, as the ISO string sent to the API. */
  date: z.string().min(1, 'Choose a show day'),
  seatIds: z
    .array(z.string().min(1))
    .min(1, 'Choose a seat')
    .max(
      MAX_SEATS_PER_BOOKING,
      `You can book up to ${MAX_SEATS_PER_BOOKING} seats at once`,
    ),
});

export type BookTicketInput = z.infer<typeof bookTicketInputSchema>;

export type BookTicketVariables = BookTicketInput & {
  concertId: string;
};

export const bookSeats = async (
  { concertId, ...input }: BookTicketVariables,
  idempotencyKey: string,
): Promise<Ticket[]> => {
  const { data, error, response } = await bookTicket({
    body: { ...input, concertId },
    headers: { 'Idempotency-Key': idempotencyKey },
  });

  // A `seatIds` request is answered with every ticket it created, in the
  // order the seats were sent.
  const tickets = data?.data;

  if (Array.isArray(tickets) && tickets.length > 0 && tickets.every(isTicket)) {
    return tickets;
  }

  throw toApiError(error, response, 'Could not book the seats');
};

type UseBookSeatsOptions = {
  mutationConfig?: MutationConfig<typeof bookSeats>;
};

export const useBookSeats = ({ mutationConfig }: UseBookSeatsOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, onError, ...restConfig } = mutationConfig || {};

  // The API uses the key to recognise a retried request, so a booking that
  // never got an answer keeps its key and cannot be booked twice.
  const lastRequest = React.useRef<{ booking: string; key: string }>();

  return useMutation({
    onSuccess: (...args) => {
      // A booking changes which seats are free, which tickets exist and how
      // much wallet is left.
      queryClient.invalidateQueries({ queryKey: ['concert-seats'] });
      queryClient.invalidateQueries({ queryKey: ['concert'] });
      queryClient.invalidateQueries({ queryKey: ['concerts'] });
      queryClient.invalidateQueries({ queryKey: ['my-tickets'] });
      // The wallet was charged — the signed-in profile is stale.
      queryClient.invalidateQueries({ queryKey: ['authenticated-user'] });
      onSuccess?.(...args);
    },
    onError: (...args) => {
      // The API answered, so that attempt is over: the next one is a new
      // booking and gets a new key.
      if (args[0] instanceof ApiError && args[0].status !== undefined) {
        lastRequest.current = undefined;
      }

      // The booking is all-or-nothing, so a conflict leaves the seats that
      // were taken meanwhile looking free until they are loaded again.
      if (args[0] instanceof ApiError && args[0].status === 409) {
        queryClient.invalidateQueries({ queryKey: ['concert-seats'] });
      }

      onError?.(...args);
    },
    ...restConfig,
    mutationFn: (variables: BookTicketVariables) => {
      const booking = JSON.stringify(variables);
      let request = lastRequest.current;

      if (request?.booking !== booking) {
        request = { booking, key: nanoid() };
        lastRequest.current = request;
      }

      return bookSeats(variables, request.key);
    },
  });
};

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';

import { toApiError } from '@/lib/api-error';
import { MutationConfig } from '@/lib/react-query';
import { emailSchema } from '@/lib/schemas';
import {
  holdConcertSeats,
  releaseConcertSeatHolds,
} from '@/shared/api/sdk.gen';

import { MAX_SEATS_PER_BOOKING } from './book-ticket';

/** The hold the API grants for the current selection. */
export type SeatHold = {
  /** Seats covered by the hold. */
  seatIds: string[];
  /** When the hold expires, as an ISO string. */
  expiresAt: string;
};

export const holdSeatsInputSchema = z.object({
  email: emailSchema,
  concertId: z.string().min(1),
  seatIds: z
    .array(z.string().min(1))
    .min(1)
    .max(
      MAX_SEATS_PER_BOOKING,
      `You can hold up to ${MAX_SEATS_PER_BOOKING} seats at once`,
    ),
  /** The show date, as the ISO string sent to the API. */
  date: z.string().min(1),
});

export type HoldSeatsInput = z.infer<typeof holdSeatsInputSchema>;

/**
 * Holds the given seats for the user for a fixed 2 minutes. The API refreshes
 * holds the user already owns, so every selection change simply re-sends the
 * full current selection.
 */
export const holdSeats = async (input: HoldSeatsInput): Promise<SeatHold> => {
  const { data, error, response } = await holdConcertSeats({
    path: { id: input.concertId },
    body: { email: input.email, seatIds: input.seatIds, date: input.date },
  });

  if (data?.data) {
    return {
      seatIds: data.data.heldSeatIds ?? [],
      expiresAt: data.data.expiresAt ?? '',
    };
  }

  throw toApiError(error, response, 'Could not hold the seats');
};

/** Releases the user's holds on the given seats (selection was abandoned). */
export const releaseSeatHolds = async (
  input: HoldSeatsInput,
): Promise<void> => {
  const { error, response } = await releaseConcertSeatHolds({
    path: { id: input.concertId },
    body: { email: input.email, seatIds: input.seatIds, date: input.date },
  });

  if (error && response?.status && response.status >= 500) {
    // An expired hold is not an error worth surfacing — the seats are free.
    throw toApiError(error, response, 'Could not release the seats');
  }
};

type UseHoldSeatsOptions = {
  concertId: string;
  mutationConfig?: MutationConfig<typeof holdSeats>;
};

export const useHoldSeats = ({
  concertId,
  mutationConfig,
}: UseHoldSeatsOptions) => {
  const queryClient = useQueryClient();
  const { onSuccess, onError, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      // Held seats change what the seat map shows other users — and the
      // holds list for this show changes for everyone.
      queryClient.invalidateQueries({ queryKey: ['concert-seats'] });
      onSuccess?.(...args);
    },
    onError: (...args) => {
      // Someone else got there first: the map is stale until reloaded.
      queryClient.invalidateQueries({ queryKey: ['concert-seats'] });
      onError?.(...args);
    },
    ...restConfig,
    mutationFn: (input: HoldSeatsInput) => holdSeats({ ...input, concertId }),
  });
};

type UseReleaseSeatHoldsOptions = {
  concertId: string;
  mutationConfig?: MutationConfig<typeof releaseSeatHolds>;
};

export const useReleaseSeatHolds = ({
  concertId,
  mutationConfig,
}: UseReleaseSeatHoldsOptions) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: ['concert-seats'] });
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: (input: HoldSeatsInput) =>
      releaseSeatHolds({ ...input, concertId }),
  });
};

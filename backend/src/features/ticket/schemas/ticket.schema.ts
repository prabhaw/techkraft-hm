import { z } from 'zod';

import { TICKET_BOOKING } from '../../../constants/config.constants.js';

// Book-ticket schema. There is no authentication — the booking user is
// identified by the `email` supplied in the body.
//
// Seats can be sent either as `seatIds` (one or more, booked all-or-nothing)
// or as the legacy single `seatId`. The parsed body always carries a
// `seatIds` array; `legacySingleSeat` records which field the client used so
// the response keeps its original shape for single-seat bookings.
export const bookTicketSchema = z
  .object({
    email: z
      .string()
      .email({ message: 'Invalid email format' })
      .nonempty({ message: 'email is required' }),
    concertId: z.string().nonempty({ message: 'concertId is required' }),
    seatId: z.string().nonempty({ message: 'seatId is required' }).optional(),
    seatIds: z
      .array(z.string().nonempty({ message: 'seatIds must not contain empty values' }))
      .min(1, { message: 'seatIds must contain at least one seat' })
      .max(TICKET_BOOKING.MAX_SEATS_PER_BOOKING, {
        message: `seatIds must contain at most ${TICKET_BOOKING.MAX_SEATS_PER_BOOKING} seats`,
      })
      .optional(),
    // The show's date. A concert has a single 8 PM show per day, so the date
    // alone identifies the showtime. JSON bodies carry it as a string.
    date: z.coerce.date({ message: 'date must be a valid date' }),
  })
  .superRefine((data, ctx) => {
    if (data.seatId === undefined && data.seatIds === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['seatIds'],
        message: 'seatId or seatIds is required',
      });
      return;
    }

    if (data.seatId !== undefined && data.seatIds !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['seatIds'],
        message: 'Provide either seatId or seatIds, not both',
      });
      return;
    }

    if (data.seatIds && new Set(data.seatIds).size !== data.seatIds.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['seatIds'],
        message: 'seatIds must not contain duplicates',
      });
    }
  })
  .transform(({ seatId, seatIds, ...rest }) => ({
    ...rest,
    seatIds: seatIds ?? [seatId as string],
    legacySingleSeat: seatId !== undefined,
  }));

// Hold/release schema — the same selection the booking will send, identified
// by email. Holds live for a fixed TTL (see SEAT_HOLD), so there is nothing
// to configure per call.
export const holdSeatsSchema = z.object({
  email: z
    .string()
    .email({ message: 'Invalid email format' })
    .nonempty({ message: 'email is required' }),
  seatIds: z
    .array(z.string().nonempty({ message: 'seatIds must not contain empty values' }))
    .min(1, { message: 'seatIds must contain at least one seat' })
    .max(TICKET_BOOKING.MAX_SEATS_PER_BOOKING, {
      message: `seatIds must contain at most ${TICKET_BOOKING.MAX_SEATS_PER_BOOKING} seats`,
    }),
  date: z.coerce.date({ message: 'date must be a valid date' }),
});

// Query schema for endpoints that identify the user by email.
export const emailQuerySchema = z.object({
  email: z
    .string()
    .email({ message: 'Invalid email format' })
    .nonempty({ message: 'Email is required' }),
});

import { http, HttpResponse } from 'msw';

import type {
  BookTicketRequest,
  HoldSeatsRequest,
  RegisterRequest,
} from '@/shared/api/types.gen';

import { db } from './db';

/**
 * Answers the API calls the app makes with the contents of the in-memory
 * database, following the response envelope from the OpenAPI document.
 */

const json = (body: Record<string, unknown>, status = 200) =>
  HttpResponse.json(body, { status });

const fail = (message: string, status: number) =>
  json({ success: false, message, data: null }, status);

const query = (request: Request) => new URL(request.url).searchParams;

export const handlers = [
  http.get('*/v1/users/profile', ({ request }) => {
    const user = db.findUserByEmail(query(request).get('email'));

    return user
      ? json({ success: true, message: 'User Found', data: user })
      : fail('User not found', 404);
  }),

  http.post('*/v1/users/register', async ({ request }) => {
    const { email, firstName, lastName } =
      (await request.json()) as RegisterRequest & { lastName?: string };

    if (!email || !firstName || firstName.length < 2) {
      return json(
        {
          success: false,
          message: 'Validation error',
          data: null,
          error: [{ path: 'email', message: 'Invalid email format' }],
        },
        400,
      );
    }

    if (db.findUserByEmail(email)) {
      return fail('User already exists with the provided Email', 400);
    }

    const user = db.addUser({
      id: crypto.randomUUID(),
      firstName,
      lastName: lastName ?? null,
      email,
      walletBalance: 0,
    });

    return json(
      { success: true, message: 'Registration successful', data: user },
      201,
    );
  }),

  http.get('*/v1/concerts', ({ request }) => {
    const search = query(request).get('search')?.toLowerCase();
    const currentActive = query(request).get('currentActive');
    const concerts = db.getConcerts().filter((concert) => {
      const matchesSearch =
        !search || concert.name.toLowerCase().includes(search);
      const matchesActive =
        currentActive === null ||
        concert.currentActive === (currentActive === 'true');

      return matchesSearch && matchesActive;
    });

    return json({ success: true, message: 'Concerts found', data: concerts });
  }),

  http.get('*/v1/concerts/:id', ({ params }) => {
    const concert = db.findConcert(String(params.id));

    return concert
      ? json({ success: true, message: 'Concert found', data: concert })
      : fail('Concert not found', 404);
  }),

  http.get('*/v1/concerts/:id/seats', ({ params, request }) => {
    const concertId = String(params.id);
    const date = query(request).get('date');

    if (!db.findConcert(concertId)) {
      return fail('Concert not found', 404);
    }

    const seats = db.getSeats(concertId).map((seat) =>
      date
        ? {
            ...seat,
            booked: Boolean(db.findTicketBySeatAndDate(seat.id, date)),
          }
        : seat,
    );

    return json({
      success: true,
      message: 'Seats found',
      data: {
        seats,
        tiers: db.tierAvailability(concertId, date ?? undefined),
        ...(date ? { heldSeatIds: db.listHeldSeatIds(concertId, date) } : {}),
      },
    });
  }),

  http.post('*/v1/concerts/:id/seats/hold', async ({ params, request }) => {
    const concertId = String(params.id);
    const { email, seatIds, date } = (await request.json()) as HoldSeatsRequest;
    const user = db.findUserByEmail(email);

    if (!user) {
      return fail('User not found', 404);
    }

    if (!seatIds.every((id) => db.findSeat(concertId, id))) {
      return fail('Seat not found for this concert', 404);
    }

    const booked = seatIds.filter((id) => db.findTicketBySeatAndDate(id, date));
    if (booked.length > 0) {
      return json(
        {
          success: false,
          message: 'One or more seats are already booked for this showtime',
          error: { conflictingSeatIds: booked },
        },
        409,
      );
    }

    // A seat held by another user blocks the whole call, all-or-nothing.
    const heldByOthers = seatIds.filter((id) => {
      const hold = db.getHold(concertId, date, id);

      return hold !== undefined && hold.userId !== user.id;
    });

    if (heldByOthers.length > 0) {
      return json(
        {
          success: false,
          message: 'One or more seats are currently held by another user',
          error: { conflictingSeatIds: heldByOthers },
        },
        409,
      );
    }

    for (const seatId of seatIds) {
      db.setHold(concertId, date, seatId, user.id);
    }

    return json({
      success: true,
      message: 'Seats held successfully',
      data: {
        heldSeatIds: seatIds,
        expiresAt: new Date(Date.now() + 120_000).toISOString(),
      },
    });
  }),

  http.delete('*/v1/concerts/:id/seats/hold', async ({ params, request }) => {
    const concertId = String(params.id);
    const { email, seatIds, date } = (await request.json()) as HoldSeatsRequest;
    const user = db.findUserByEmail(email);

    if (!user) {
      return fail('User not found', 404);
    }

    const releasedSeatIds = seatIds.filter((id) => {
      const hold = db.getHold(concertId, date, id);

      if (!hold || hold.userId !== user.id) {
        return false;
      }

      db.releaseHold(concertId, date, id);
      return true;
    });

    return json({
      success: true,
      message: 'Seat holds released successfully',
      data: { releasedSeatIds },
    });
  }),

  http.post('*/v1/tickets', async ({ request }) => {
    if (!request.headers.get('Idempotency-Key')) {
      return fail('Idempotency-Key header is required', 400);
    }

    const { email, concertId, seatId, seatIds, date } =
      (await request.json()) as BookTicketRequest;
    // `seatIds` books several seats together; `seatId` is the legacy
    // single-seat shape, which is answered with a single ticket.
    const requestedSeatIds = seatIds ?? (seatId ? [seatId] : []);
    const user = db.findUserByEmail(email);

    if (!user) {
      return fail('User not found', 404);
    }

    if (
      requestedSeatIds.length === 0 ||
      !requestedSeatIds.every((id) => db.findSeat(concertId, id))
    ) {
      return fail('Seat not found for this concert', 404);
    }

    if (!db.findConcert(concertId)?.currentActive) {
      return fail('Concert is not active for booking', 409);
    }

    // All or nothing: one taken seat means none of them is booked.
    const conflictingSeatIds = requestedSeatIds.filter((id) => {
      const booked = Boolean(db.findTicketBySeatAndDate(id, date));
      const hold = db.getHold(concertId, date, id);

      return booked || (hold !== undefined && hold.userId !== user.id);
    });

    if (conflictingSeatIds.length > 0) {
      return json(
        {
          success: false,
          message: seatIds
            ? 'One or more seats are already booked for this showtime'
            : 'Seat is already booked for this showtime',
          error: { conflictingSeatIds },
        },
        409,
      );
    }

    // The wallet has to cover the total, exactly like the API's conditional
    // charge does.
    const totalCents = requestedSeatIds.reduce(
      (sum, id) => sum + (db.findSeat(concertId, id)?.priceCents ?? 0),
      0,
    );

    if (!db.chargeWallet(user.id, totalCents)) {
      return json(
        {
          success: false,
          message: 'Insufficient wallet balance',
          error: { totalCents, walletBalanceCents: user.walletBalance },
        },
        402,
      );
    }

    const tickets = requestedSeatIds.map((id) =>
      db.addTicket({ userId: user.id, concertId, seatId: id, date }),
    );

    // The seats are sold — the buyer's holds on them are moot.
    for (const seatId of requestedSeatIds) {
      db.releaseHold(concertId, date, seatId);
    }

    return json(
      {
        success: true,
        message: 'Ticket booked successfully',
        data: seatIds ? tickets : tickets[0],
      },
      201,
    );
  }),

  http.get('*/v1/tickets/mine', ({ request }) => {
    const user = db.findUserByEmail(query(request).get('email'));

    if (!user) {
      return fail('User not found', 404);
    }

    return json({
      success: true,
      message: 'Tickets found',
      data: db.getTicketsByUserId(user.id),
    });
  }),

  http.delete('*/v1/tickets/:id', ({ params, request }) => {
    const user = db.findUserByEmail(query(request).get('email'));

    if (!user) {
      return fail('User not found', 404);
    }

    const ticket = db.findTicket(String(params.id));

    if (!ticket) {
      return fail('Ticket not found', 404);
    }

    if (ticket.userId !== user.id) {
      return fail('You do not own this ticket', 403);
    }

    db.removeTicket(ticket.id);
    // The price paid goes back to the wallet, as the API's refund does.
    db.refundWallet(user.id, ticket.priceCents);

    return json({
      success: true,
      message: 'Ticket cancelled successfully',
      data: ticket,
    });
  }),
];

import { http, HttpResponse } from 'msw';

import type {
  BookTicketRequest,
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
    });

    return json(
      { success: true, message: 'Registration successful', data: user },
      201,
    );
  }),

  http.get('*/v1/movies', ({ request }) => {
    const search = query(request).get('search')?.toLowerCase();
    const currentActive = query(request).get('currentActive');
    const movies = db.getMovies().filter((movie) => {
      const matchesSearch =
        !search || movie.name.toLowerCase().includes(search);
      const matchesActive =
        currentActive === null ||
        movie.currentActive === (currentActive === 'true');

      return matchesSearch && matchesActive;
    });

    return json({ success: true, message: 'Movies found', data: movies });
  }),

  http.get('*/v1/movies/:id', ({ params }) => {
    const movie = db.findMovie(String(params.id));

    return movie
      ? json({ success: true, message: 'Movie found', data: movie })
      : fail('Movie not found', 404);
  }),

  http.get('*/v1/movies/:id/seats', ({ params, request }) => {
    const movieId = String(params.id);
    const date = query(request).get('date');

    if (!db.findMovie(movieId)) {
      return fail('Movie not found', 404);
    }

    const seats = db.getSeats(movieId).map((seat) =>
      date
        ? {
            ...seat,
            booked: Boolean(db.findTicketBySeatAndDate(seat.id, date)),
          }
        : seat,
    );

    return json({ success: true, message: 'Seats found', data: seats });
  }),

  http.post('*/v1/tickets', async ({ request }) => {
    if (!request.headers.get('Idempotency-Key')) {
      return fail('Idempotency-Key header is required', 400);
    }

    const { email, movieId, seatId, seatIds, date } =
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
      !requestedSeatIds.every((id) => db.findSeat(movieId, id))
    ) {
      return fail('Seat not found for this movie', 404);
    }

    if (!db.findMovie(movieId)?.currentActive) {
      return fail('Movie is not active for booking', 409);
    }

    // All or nothing: one taken seat means none of them is booked.
    const conflictingSeatIds = requestedSeatIds.filter((id) =>
      db.findTicketBySeatAndDate(id, date),
    );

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

    const tickets = requestedSeatIds.map((id) =>
      db.addTicket({ userId: user.id, movieId, seatId: id, date }),
    );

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

    return json({
      success: true,
      message: 'Ticket cancelled successfully',
      data: ticket,
    });
  }),
];

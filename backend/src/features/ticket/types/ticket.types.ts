export interface BookTicketInputTypes {
  /** Email of the user the tickets are booked for (there is no auth). */
  email: string;
  movieId: string;
  /**
   * Seats to book in one all-or-nothing booking — at least one. A legacy
   * `seatId` is normalised into a one-element array by the Zod schema.
   */
  seatIds: string[];
  /** Showtime, coerced to a Date by the Zod schema. */
  date: Date;
  /** True when the client sent the legacy single-seat `seatId` field. */
  legacySingleSeat?: boolean;
}

export interface TicketRecord {
  id: string;
  date: Date;
  createdAt: Date;
  updatedAt: Date;
  userId: string;
  movieId: string;
  seatId: string;
  movie: { name: string } | null;
  seat: { row: number; col: number } | null;
}

/**
 * A seat as the booking path needs it: coordinates, the movie it belongs to,
 * and whether it is already taken for the requested showtime.
 */
export interface SeatForBooking {
  id: string;
  row: number;
  col: number;
  movieId: string | null;
  movie: { name: string; currentActive: boolean } | null;
  booked: boolean;
}

/** Scalar columns of a ticket the booking transaction inserted. */
export interface CreatedTicketRow {
  id: string;
  date: Date;
  createdAt: Date;
  updatedAt: Date;
  userId: string;
  movieId: string;
  seatId: string;
}

/** Durable idempotency record — one per user and Idempotency-Key. */
export interface IdempotencyRecordRow {
  id: string;
  userId: string;
  key: string;
  fingerprint: string;
  status: string;
  claimToken: string | null;
  ticketIds: string[];
  claimExpiresAt: Date;
  expiresAt: Date;
}

/** The idempotency claim a request owns while it books. */
export interface IdempotencyClaim {
  id: string;
  token: string;
}

/** Everything `createTickets` needs to book and settle the claim atomically. */
export interface CreateTicketsParams {
  userId: string;
  movieId: string;
  seatIds: string[];
  date: Date;
  claim: IdempotencyClaim;
}

/**
 * Result of a booking attempt. `statusCode` and `replayed` let the controller
 * distinguish a fresh booking (201) from an idempotent replay (200) without
 * guessing from the message.
 */
export interface BookingResult {
  success: boolean;
  message: string;
  /** The booked tickets, in the order the seats were requested. */
  tickets?: TicketRecord[];
  statusCode: number;
  replayed?: boolean;
  /** Seats that blocked the booking — already booked or being booked right now. */
  conflictingSeatIds?: string[];
  /**
   * True when Redis was unavailable and the booking ran without seat locks.
   * Correctness is unaffected (the unique constraint still applies); the
   * controller surfaces it so the degraded mode is observable.
   */
  degraded?: boolean;
}

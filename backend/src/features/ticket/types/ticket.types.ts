import type { TicketTier } from '../../../generated/prisma/client.js';

export interface BookTicketInputTypes {
  /** Email of the user the tickets are booked for (there is no auth). */
  email: string;
  concertId: string;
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
  /** Price tier of the seat at booking time. */
  tier: TicketTier;
  /** Price actually paid, in USD cents. */
  priceCents: number;
  createdAt: Date;
  updatedAt: Date;
  userId: string;
  concertId: string;
  seatId: string;
  concert: { name: string } | null;
  seat: { row: number; col: number } | null;
}

/**
 * A seat as the booking path needs it: coordinates, tier, the concert it
 * belongs to, and whether it is already taken for the requested showtime.
 */
export interface SeatForBooking {
  id: string;
  row: number;
  col: number;
  tier: TicketTier;
  concertId: string | null;
  concert: { name: string; currentActive: boolean } | null;
  booked: boolean;
}

/** Scalar columns of a ticket the booking transaction inserted. */
export interface CreatedTicketRow {
  id: string;
  date: Date;
  tier: TicketTier;
  priceCents: number;
  createdAt: Date;
  updatedAt: Date;
  userId: string;
  concertId: string;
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

/** Tier and price of one seat of a booking, aligned with `seatIds` order. */
export interface SeatPrice {
  seatId: string;
  tier: TicketTier;
  priceCents: number;
}

/** Everything `createTickets` needs to book and settle the claim atomically. */
export interface CreateTicketsParams {
  userId: string;
  concertId: string;
  seatIds: string[];
  /** Tier and price per seat, in `seatIds` order. */
  seatPrices: SeatPrice[];
  /** Total price of the booking in USD cents, deducted from the wallet. */
  totalCents: number;
  date: Date;
  claim: IdempotencyClaim;
}

/** Why a booking was refused for lack of prepaid wallet balance. */
export interface BalanceError {
  /** Total price of the requested seats, in USD cents. */
  totalCents: number;
  /** The user's wallet balance at that moment, in USD cents. */
  walletBalanceCents: number;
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
  /** Set when the booking was refused because the wallet cannot cover it. */
  balanceError?: BalanceError;
  /**
   * True when Redis was unavailable and the booking ran without seat locks.
   * Correctness is unaffected (the unique constraint still applies); the
   * controller surfaces it so the degraded mode is observable.
   */
  degraded?: boolean;
}

/** Body of POST/DELETE /concerts/:id/seats/hold. */
export interface HoldSeatsInputTypes {
  /** Email of the user the holds belong to (there is no auth). */
  email: string;
  concertId: string;
  seatIds: string[];
  /** Showtime, coerced to a Date by the Zod schema. */
  date: Date;
}

/** Result of a hold or release call. */
export interface HoldResult {
  success: boolean;
  message: string;
  statusCode: number;
  /** Seats now held by the user (hold call). */
  heldSeatIds?: string[];
  /** When the holds expire, as an ISO string (hold call). */
  expiresAt?: string;
  /** Holds this call released (release call). */
  releasedSeatIds?: string[];
  /** Seats that blocked the call — booked or held by another user. */
  conflictingSeatIds?: string[];
  /** True when Redis was unavailable and the holds are not enforced. */
  degraded?: boolean;
}

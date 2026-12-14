import type { TicketTierName } from '../../../constants/config.constants.js';
import type { TicketTier } from '../../../generated/prisma/client.js';

export interface CreateConcertInputTypes {
  name: string;
  /** Concert/start date, coerced to a Date by the Zod schema. */
  start?: Date;
  currentActive: boolean;
}

export interface UpdateConcertInputTypes {
  name?: string;
  start?: Date;
  currentActive?: boolean;
}

export interface ConcertListQueryTypes {
  /** Only concerts that are currently active / inactive. */
  currentActive?: boolean;
  /** Case-insensitive substring match on the concert name. */
  search?: string;
}

export interface SeatInputTypes {
  row: number;
  col: number;
  tier: TicketTierName;
}

export interface ConcertSeatsQueryTypes {
  /** Showtime to report availability for. Always an 8 PM show of that date. */
  date?: Date;
}

export interface SeatTypes {
  id: string;
  row: number;
  col: number;
  tier: TicketTier;
  /** Price of the seat's tier, in USD cents. */
  priceCents: number;
  /** Whether the seat has a ticket for the requested showtime. Only present when a showtime was requested. */
  booked?: boolean;
}

/** Availability of one tier for the requested showtime. */
export interface TierAvailabilityTypes {
  tier: TicketTier;
  /** Human-facing tier name, e.g. "Front Row". */
  label: string;
  /** Tier price in USD cents. */
  priceCents: number;
  /** Seats of this tier in the concert's seat matrix. */
  total: number;
  /** Seats of this tier still free for the showtime (equals `total` when no showtime was requested). */
  available: number;
}

/**
 * A seat as the repository reads it — the tier comes from the row, the price
 * is added by the service from the tier.
 */
export interface SeatRowTypes {
  id: string;
  row: number;
  col: number;
  tier: TicketTier;
  /** Whether the seat has a ticket for the requested showtime. Only present when a showtime was requested. */
  booked?: boolean;
}

/**
 * Response of GET /concerts/:id/seats — the full seat matrix with tier prices,
 * per-tier availability counts and the seats currently held by other users.
 */
export interface ConcertSeatsTypes {
  seats: SeatTypes[];
  tiers: TierAvailabilityTypes[];
  /**
   * Seats with an active 2-minute hold (see SeatHoldService). Only present when
   * a showtime was requested — holds always belong to one specific show.
   */
  heldSeatIds?: string[];
}

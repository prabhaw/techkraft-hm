import { nanoid } from 'nanoid';

import type {
  Concert,
  Seat,
  Ticket,
  TierAvailability,
  TicketTier,
  UserProfile,
} from '@/shared/api/types.gen';

/**
 * A small in-memory stand-in for the API's database, so tests can create
 * users, concerts, holds and tickets and then check what the UI does with
 * them.
 */

const SEAT_ROWS = 10;
const SEAT_COLUMNS = 6;

/** Tier prices in USD cents, mirroring the API's catalogue. */
export const TIER_PRICES: Record<TicketTier, number> = {
  VIP: 10_000,
  FRONT_ROW: 5_000,
  GA: 1_000,
};

export const TIER_LABELS: Record<TicketTier, string> = {
  VIP: 'VIP',
  FRONT_ROW: 'Front Row',
  GA: 'GA',
};

/** Row 1 is VIP, rows 2-4 are Front Row, the rest General Admission. */
const tierForRow = (row: number): TicketTier =>
  row === 1 ? 'VIP' : row <= 4 ? 'FRONT_ROW' : 'GA';

/** How long a checkout hold lasts. */
export const HOLD_TTL_MS = 120_000;

type SeatHold = {
  /** Id of the user holding the seat. */
  userId: string;
  /** When the hold expires, as an epoch timestamp. */
  expiresAt: number;
};

const users: UserProfile[] = [];
const concerts: Concert[] = [];
const seatsByConcert = new Map<string, Seat[]>();
const tickets: Ticket[] = [];
/** Hold per concert + show date + seat. */
const holds = new Map<string, SeatHold>();

const holdKey = (concertId: string, date: string, seatId: string) =>
  `${concertId}:${date}:${seatId}`;

const reset = () => {
  users.length = 0;
  concerts.length = 0;
  seatsByConcert.clear();
  tickets.length = 0;
  holds.clear();
};

const addUser = (user: UserProfile) => {
  users.push(user);

  return user;
};

const findUserByEmail = (email: string | null | undefined) =>
  users.find((user) => user.email === email);

const findUserById = (id: string) => users.find((user) => user.id === id);

const chargeWallet = (userId: string, cents: number) => {
  const user = findUserById(userId);

  if (!user || user.walletBalance < cents) {
    return false;
  }

  user.walletBalance -= cents;
  return true;
};

const refundWallet = (userId: string, cents: number) => {
  const user = findUserById(userId);
  if (user) {
    user.walletBalance += cents;
  }
};

const withCounts = (concert: Concert): Concert => ({
  ...concert,
  _count: {
    seat: seatsByConcert.get(concert.id)?.length ?? 0,
    tickets: tickets.filter((ticket) => ticket.concertId === concert.id).length,
  },
});

const addConcert = ({
  name,
  start = null,
  currentActive = true,
}: {
  name: string;
  start?: string | null;
  currentActive?: boolean;
}) => {
  const now = new Date().toISOString();
  const concert: Concert = {
    id: nanoid(),
    name,
    start,
    currentActive,
    createdAt: now,
    updatedAt: now,
    _count: { seat: SEAT_ROWS * SEAT_COLUMNS, tickets: 0 },
  };

  concerts.unshift(concert);
  seatsByConcert.set(
    concert.id,
    Array.from({ length: SEAT_ROWS }, (_, row) =>
      Array.from({ length: SEAT_COLUMNS }, (_, col) => ({
        id: nanoid(),
        row: row + 1,
        col: col + 1,
        tier: tierForRow(row + 1),
        priceCents: TIER_PRICES[tierForRow(row + 1)],
      })),
    ).flat(),
  );

  return concert;
};

const getConcerts = () => concerts.map(withCounts);

const findConcert = (id: string) => {
  const concert = concerts.find((entry) => entry.id === id);

  return concert ? withCounts(concert) : undefined;
};

const getSeats = (concertId: string) => seatsByConcert.get(concertId) ?? [];

const findSeat = (concertId: string, seatId: string) =>
  getSeats(concertId).find((seat) => seat.id === seatId);

/** Drops the holds that expired — the API's Redis TTL does this for real. */
const pruneExpiredHolds = () => {
  const now = Date.now();

  for (const [key, hold] of holds) {
    if (hold.expiresAt <= now) {
      holds.delete(key);
    }
  }
};

/** Seats held for the show, whoever holds them. */
const listHeldSeatIds = (concertId: string, date: string) => {
  pruneExpiredHolds();

  return getSeats(concertId)
    .filter((seat) => holds.has(holdKey(concertId, date, seat.id)))
    .map((seat) => seat.id);
};

const getHold = (concertId: string, date: string, seatId: string) => {
  pruneExpiredHolds();

  return holds.get(holdKey(concertId, date, seatId));
};

const setHold = (
  concertId: string,
  date: string,
  seatId: string,
  userId: string,
) => {
  holds.set(holdKey(concertId, date, seatId), {
    userId,
    expiresAt: Date.now() + HOLD_TTL_MS,
  });
};

const releaseHold = (concertId: string, date: string, seatId: string) => {
  holds.delete(holdKey(concertId, date, seatId));
};

/** Availability of each tier for one show. */
const tierAvailability = (
  concertId: string,
  date?: string,
): TierAvailability[] => {
  const seats = getSeats(concertId);

  return (['VIP', 'FRONT_ROW', 'GA'] as TicketTier[]).map((tier) => {
    const ofTier = seats.filter((seat) => seat.tier === tier);

    return {
      tier,
      label: TIER_LABELS[tier],
      priceCents: TIER_PRICES[tier],
      total: ofTier.length,
      available: date
        ? ofTier.filter(
            (seat) =>
              !findTicketBySeatAndDate(seat.id, date) &&
              !holds.has(holdKey(concertId, date, seat.id)),
          ).length
        : ofTier.length,
    };
  });
};

const addTicket = ({
  userId,
  concertId,
  seatId,
  date,
}: {
  userId: string;
  concertId: string;
  seatId: string;
  date: string;
}) => {
  const seat = findSeat(concertId, seatId);
  const concert = findConcert(concertId);

  if (!seat || !concert) {
    return undefined;
  }

  const now = new Date().toISOString();
  const ticket: Ticket = {
    id: nanoid(),
    date,
    tier: seat.tier,
    priceCents: seat.priceCents,
    createdAt: now,
    updatedAt: now,
    userId,
    concertId,
    seatId,
    concert: { name: concert.name },
    seat: { row: seat.row, col: seat.col },
  };

  tickets.push(ticket);

  return ticket;
};

const findTicketBySeatAndDate = (seatId: string, date: string) =>
  tickets.find((ticket) => ticket.seatId === seatId && ticket.date === date);

const findTicket = (id: string) => tickets.find((ticket) => ticket.id === id);

const getTicketsByUserId = (userId: string) =>
  tickets
    .filter((ticket) => ticket.userId === userId)
    .sort((a, b) => a.date.localeCompare(b.date));

const removeTicket = (id: string) => {
  const index = tickets.findIndex((ticket) => ticket.id === id);

  if (index === -1) {
    return undefined;
  }

  return tickets.splice(index, 1)[0];
};

export const db = {
  reset,
  addUser,
  findUserByEmail,
  findUserById,
  chargeWallet,
  refundWallet,
  addConcert,
  getConcerts,
  findConcert,
  getSeats,
  findSeat,
  tierAvailability,
  listHeldSeatIds,
  getHold,
  setHold,
  releaseHold,
  addTicket,
  findTicketBySeatAndDate,
  findTicket,
  getTicketsByUserId,
  removeTicket,
};

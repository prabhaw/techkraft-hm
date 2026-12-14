import { IDEMPOTENCY_STATUS, TICKET_BOOKING } from '../../../constants/config.constants.js';
import { Prisma, PrismaClient } from '../../../generated/prisma/client.js';
import {
  CreatedTicketRow,
  CreateTicketsParams,
  IdempotencyRecordRow,
  SeatForBooking,
} from '../types/ticket.types.js';

// Fields returned for every ticket query, with the concert name and seat
// coordinates joined in so the client does not need follow-up requests.
const ticketSelect = {
  id: true,
  date: true,
  tier: true,
  priceCents: true,
  createdAt: true,
  updatedAt: true,
  userId: true,
  concertId: true,
  seatId: true,
  concert: { select: { name: true } },
  seat: { select: { row: true, col: true } },
} satisfies Prisma.TicketSelect;

// Scalar columns of an inserted ticket. The concert name and seat coordinates
// are attached by the service from the seat lookup it already performed, so
// the insert does not need a follow-up join to build the response.
const createdTicketSelect = {
  id: true,
  date: true,
  tier: true,
  priceCents: true,
  createdAt: true,
  updatedAt: true,
  userId: true,
  concertId: true,
  seatId: true,
} satisfies Prisma.TicketSelectCreateManyAndReturn;

/**
 * Thrown when the idempotency claim was taken over while the booking was in
 * flight. Throwing rolls the transaction back, so no ticket is sold for a
 * request that no longer owns the key.
 */
export class ClaimLostError extends Error {
  constructor() {
    super('Idempotency claim was taken over by another request');
    this.name = 'ClaimLostError';
  }
}

/**
 * Thrown when the wallet cannot cover the booking. The conditional deduction
 * matched no row and the transaction rolled back, so nothing was sold.
 */
export class InsufficientBalanceError extends Error {
  constructor() {
    super('Insufficient wallet balance');
    this.name = 'InsufficientBalanceError';
  }
}

export class TicketRepository {
  private prisma: PrismaClient;

  constructor(prismaClient: PrismaClient) {
    this.prisma = prismaClient;
  }

  /** Resolve the booking user by email (there is no auth; clients send it). */
  async findUserByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
  }

  /** The user's current wallet balance, in USD cents. */
  async findWalletBalance(userId: string): Promise<number> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { walletBalance: true },
    });
    return user?.walletBalance ?? 0;
  }

  /**
   * One query for everything the booking needs to know about the requested
   * seats: that they exist, which concert they belong to, their price tier,
   * whether that concert is bookable, and whether the seats are already taken
   * for the showtime.
   *
   * Merging the checks means a seat that is already sold is rejected before
   * any lock is taken — the common "contention" case costs one indexed read
   * instead of a wait.
   */
  async findSeatsForBooking(seatIds: string[], date: Date): Promise<SeatForBooking[]> {
    const seats = await this.prisma.seatArrangement.findMany({
      where: { id: { in: seatIds } },
      select: {
        id: true,
        row: true,
        col: true,
        tier: true,
        concertId: true,
        concert: { select: { name: true, currentActive: true } },
        tickets: { where: { date }, select: { id: true } },
      },
    });

    return seats.map(({ tickets, ...seat }) => ({ ...seat, booked: tickets.length > 0 }));
  }

  async findById(ticketId: string) {
    return this.prisma.ticket.findUnique({
      where: { id: ticketId },
      select: ticketSelect,
    });
  }

  /** Tickets by id, returned in the order the ids were given. */
  async findByIds(ticketIds: string[]) {
    const tickets = await this.prisma.ticket.findMany({
      where: { id: { in: ticketIds } },
      select: ticketSelect,
    });

    const byId = new Map(tickets.map(ticket => [ticket.id, ticket]));
    return ticketIds.map(id => byId.get(id)).filter(ticket => ticket !== undefined);
  }

  async findByUser(userId: string) {
    return this.prisma.ticket.findMany({
      where: { userId },
      select: ticketSelect,
      orderBy: { date: 'asc' },
    });
  }

  /**
   * Charge the wallet, insert every ticket and mark the idempotency claim
   * completed in a single transaction — three statements, one commit.
   *
   * This is the last line of defence against double-booking (see
   * DOUBLE_BOOKING.md): whatever happened in the layers above, the unique
   * constraint on (seatId, date) rejects a duplicate here — and because the
   * charge, the insert and the claim completion share one transaction, a
   * rejected booking rolls back in full. A lost race never charges a wallet
   * or completes a claim.
   *
   * - The charge is a conditional update: it matches only while the balance
   *   still covers the total, so two bookings racing for the same wallet
   *   cannot both spend it, and a short balance simply matches nothing.
   * - The insert is one multi-row statement, so booking ten seats is one round
   *   trip and a duplicate seat aborts the whole statement (all-or-nothing)
   *   instead of leaving a partial booking behind.
   * - Marking the claim inside the same transaction is what makes a retry
   *   safe: the tickets and the record that describes them commit together, so
   *   a crash between the two is impossible.
   */
  async createTickets(params: CreateTicketsParams): Promise<CreatedTicketRow[]> {
    const { userId, concertId, seatIds, seatPrices, totalCents, date, claim } = params;

    return this.prisma.$transaction(async tx => {
      // Compare-and-set on the balance: the decrement only happens when the
      // wallet still covers the total. A concurrent booking that spends the
      // balance first leaves this one matching nothing.
      const { count } = await tx.user.updateMany({
        where: { id: userId, walletBalance: { gte: totalCents } },
        data: { walletBalance: { decrement: totalCents } },
      });

      if (count !== 1) {
        throw new InsufficientBalanceError();
      }

      const priceBySeatId = new Map(seatPrices.map(seatPrice => [seatPrice.seatId, seatPrice]));
      const created = await tx.ticket.createManyAndReturn({
        data: seatIds.map(seatId => {
          const seatPrice = priceBySeatId.get(seatId);
          return {
            userId,
            concertId,
            seatId,
            date,
            tier: seatPrice?.tier ?? 'GA',
            priceCents: seatPrice?.priceCents ?? 0,
          };
        }),
        select: createdTicketSelect,
      });

      const { count: completedCount } = await tx.idempotencyRecord.updateMany({
        // Compare-and-set: only the request that still owns the claim may
        // complete it. If the claim expired and was taken over meanwhile, the
        // update matches nothing and the whole transaction rolls back.
        where: {
          id: claim.id,
          claimToken: claim.token,
          status: IDEMPOTENCY_STATUS.IN_PROGRESS,
        },
        data: {
          status: IDEMPOTENCY_STATUS.COMPLETED,
          ticketIds: created.map(ticket => ticket.id),
          claimToken: null,
          expiresAt: new Date(Date.now() + TICKET_BOOKING.IDEMPOTENCY_TTL_SECONDS * 1000),
        },
      });

      if (completedCount !== 1) {
        throw new ClaimLostError();
      }

      return created;
    });
  }

  /**
   * Cancel a ticket and refund its price to the owner's wallet, atomically.
   * Returns the deleted ticket, or null when it does not exist.
   */
  async cancelTicket(ticketId: string) {
    return this.prisma.$transaction(async tx => {
      const ticket = await tx.ticket.findUnique({
        where: { id: ticketId },
        select: ticketSelect,
      });
      if (!ticket) {
        return null;
      }

      await tx.ticket.delete({ where: { id: ticketId } });

      // Refund exactly what was paid — the price snapshot on the ticket.
      await tx.user.update({
        where: { id: ticket.userId },
        data: { walletBalance: { increment: ticket.priceCents } },
      });

      return ticket;
    });
  }

  // --- Idempotency records -------------------------------------------------
  // The record is durable (Postgres) rather than cached in Redis, so a retry
  // stays correct through a Redis loss, a failover or a restart.

  /** The record for this user/key pair, if any. */
  async findIdempotencyRecord(userId: string, key: string): Promise<IdempotencyRecordRow | null> {
    return this.prisma.idempotencyRecord.findUnique({
      where: { userId_key: { userId, key } },
    });
  }

  /**
   * Claim the key by inserting an in-progress record. The unique index on
   * (userId, key) makes this atomic: a second request with the same key gets a
   * unique violation and must read the winner's record instead.
   */
  async createIdempotencyClaim(params: {
    userId: string;
    key: string;
    fingerprint: string;
    claimToken: string;
    claimExpiresAt: Date;
    expiresAt: Date;
  }): Promise<IdempotencyRecordRow> {
    return this.prisma.idempotencyRecord.create({
      data: { ...params, status: IDEMPOTENCY_STATUS.IN_PROGRESS, ticketIds: [] },
    });
  }

  /**
   * Take over a claim whose owner died mid-booking. Compare-and-set on the
   * expired claim: the update moves `claimExpiresAt` into the future, so a
   * second contender no longer matches.
   */
  async takeOverStaleIdempotencyClaim(params: {
    id: string;
    now: Date;
    fingerprint: string;
    claimToken: string;
    claimExpiresAt: Date;
    expiresAt: Date;
  }): Promise<boolean> {
    const { id, now, ...data } = params;

    const { count } = await this.prisma.idempotencyRecord.updateMany({
      where: { id, status: IDEMPOTENCY_STATUS.IN_PROGRESS, claimExpiresAt: { lte: now } },
      data: { ...data, ticketIds: [] },
    });

    return count === 1;
  }

  /**
   * Replace a record that is past its expiry, so a key can be reused after its
   * 24 hours. Compare-and-set on the expiry for the same reason as above.
   */
  async replaceExpiredIdempotencyRecord(params: {
    id: string;
    now: Date;
    fingerprint: string;
    claimToken: string;
    claimExpiresAt: Date;
    expiresAt: Date;
  }): Promise<boolean> {
    const { id, now, ...data } = params;

    const { count } = await this.prisma.idempotencyRecord.updateMany({
      where: { id, expiresAt: { lte: now } },
      data: { ...data, status: IDEMPOTENCY_STATUS.IN_PROGRESS, ticketIds: [] },
    });

    return count === 1;
  }

  /** Drop a completed record whose tickets no longer exist (they were cancelled). */
  async deleteCompletedIdempotencyRecord(id: string): Promise<void> {
    await this.prisma.idempotencyRecord.deleteMany({
      where: { id, status: IDEMPOTENCY_STATUS.COMPLETED },
    });
  }

  /** Release an in-progress claim, but only if this request still owns it. */
  async releaseIdempotencyClaim(id: string, claimToken: string): Promise<void> {
    await this.prisma.idempotencyRecord.deleteMany({
      where: { id, claimToken, status: IDEMPOTENCY_STATUS.IN_PROGRESS },
    });
  }
}

import { createHash, randomUUID } from 'node:crypto';

import type { Redis } from 'ioredis';
import { unifiedResponse } from 'uni-response';

import {
  IDEMPOTENCY_STATUS,
  TICKET_BOOKING,
  TICKET_TIERS,
} from '../../../constants/config.constants.js';
import { ERROR, SUCCESS } from '../../../constants/messages.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { CircuitBreaker } from '../../../utils/circuit-breaker.js';
import {
  ClaimLostError,
  InsufficientBalanceError,
  TicketRepository,
} from '../repositories/ticket.repository.js';
import {
  BalanceError,
  BookingResult,
  BookTicketInputTypes,
  CreatedTicketRow,
  IdempotencyClaim,
  IdempotencyRecordRow,
  SeatForBooking,
  SeatPrice,
  TicketRecord,
} from '../types/ticket.types.js';
import { SeatHoldService } from './seat-hold.service.js';

/**
 * Acquire every requested seat lock, all-or-nothing, in one atomic call.
 *
 * A Lua script runs without interleaving, so no other request can slip in
 * between the check and the write: either every key is free and all are
 * locked, or nothing is locked and the first blocked key's position is
 * returned. That removes both the deadlock risk of locking seats one by one
 * and the window in which a request holds some seats while waiting for others.
 *
 * Returns 0 when everything was locked, otherwise the 1-based position of the
 * first blocked key.
 */
const ACQUIRE_LOCKS_SCRIPT = `
for i = 1, #KEYS do
  if redis.call('exists', KEYS[i]) == 1 then
    return i
  end
end
for i = 1, #KEYS do
  redis.call('set', KEYS[i], ARGV[1], 'PX', ARGV[2])
end
return 0
`;

/**
 * Release every lock this request still owns. Comparing the token prevents
 * deleting a lock that expired and was re-acquired by someone else.
 */
const RELEASE_LOCKS_SCRIPT = `
local released = 0
for i = 1, #KEYS do
  if redis.call('get', KEYS[i]) == ARGV[1] then
    redis.call('del', KEYS[i])
    released = released + 1
  end
end
return released
`;

const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Delay before the next attempt: exponential backoff with jitter, capped.
 * Jitter keeps many waiters on one showtime from retrying in lockstep.
 */
const backoffDelay = (attempt: number): number => {
  const base = Math.min(
    TICKET_BOOKING.LOCK_POLL_MS * 2 ** attempt,
    TICKET_BOOKING.LOCK_POLL_MAX_MS,
  );
  return Math.round(base * (0.5 + Math.random()));
};

/** Success message matching the number of tickets in a booking. */
const bookedMessage = (ticketCount: number): string =>
  ticketCount > 1 ? SUCCESS.TICKETS_BOOKED : SUCCESS.TICKET_BOOKED;

/** Failure message for a booking of `seatCount` seats that hit taken seats. */
const seatsTakenMessage = (seatCount: number): string =>
  seatCount > 1 ? ERROR.SEATS_ALREADY_BOOKED : ERROR.SEAT_ALREADY_BOOKED;

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/** Tier and price of one seat, for the booking's wallet charge. */
const seatPriceOf = (seat: SeatForBooking): SeatPrice => ({
  seatId: seat.id,
  tier: seat.tier,
  priceCents: TICKET_TIERS[seat.tier].priceCents,
});

/** Outcome of trying to claim an idempotency key. */
type ClaimOutcome =
  { claimed: true; claim: IdempotencyClaim } | { claimed: false; result: BookingResult };

/** Outcome of trying to lock the requested seats. */
type LockOutcome = {
  /** First seat that could not be locked, or null when all were locked. */
  blockedSeatId: string | null;
  /** False when Redis was unavailable and the booking runs without locks. */
  locked: boolean;
};

export class TicketService {
  private readonly redisBreaker = new CircuitBreaker(
    TICKET_BOOKING.REDIS_FAILURE_THRESHOLD,
    TICKET_BOOKING.REDIS_FAILURE_COOLDOWN_MS,
  );

  constructor(
    private readonly ticketRepository: TicketRepository,
    private readonly redis: Redis,
    private readonly seatHoldService: SeatHoldService,
  ) {}

  /**
   * Redis key for the lock serialising bookings of one seat at one showtime.
   *
   * The `{concertId:showtime}` hash tag puts every lock of a showtime in the
   * same Redis Cluster slot, which the multi-key script above requires.
   */
  private lockKey(concertId: string, dateISO: string, seatId: string): string {
    return `ticket:lock:{${concertId}:${dateISO}}:${seatId}`;
  }

  /** Resolve a user id from an email; null when no user has that email. */
  private async findUserIdByEmail(email: string): Promise<string | null> {
    const user = await this.ticketRepository.findUserByEmail(email);
    return user?.id ?? null;
  }

  /** Stable fingerprint of a booking payload, used to detect key reuse. */
  private fingerprint(userId: string, input: BookTicketInputTypes, dateISO: string): string {
    return createHash('sha256')
      .update(`${userId}|${input.concertId}|${input.seatIds.join(',')}|${dateISO}`)
      .digest('hex');
  }

  /**
   * Run a Redis operation, falling back when Redis is unhealthy.
   *
   * Redis is an optimisation here — the unique constraint on (seatId, date) is
   * what guarantees correctness — so an unreachable or slow Redis degrades the
   * booking to "no locks" instead of failing it, and the breaker stops every
   * subsequent request from paying the same failure latency.
   */
  private async runRedis<T>(operation: () => Promise<T>, fallback: T): Promise<T> {
    if (this.redisBreaker.isOpen()) {
      return fallback;
    }

    try {
      const result = await operation();
      this.redisBreaker.recordSuccess();
      return result;
    } catch {
      this.redisBreaker.recordFailure();
      return fallback;
    }
  }

  /**
   * Lock every requested seat, waiting a bounded amount of time for a
   * competing booking to finish. Never blocks past LOCK_WAIT_MS: a contended
   * request answers 409 quickly so the client can retry, rather than holding
   * the connection open for seconds.
   */
  private async acquireSeatLocks(
    concertId: string,
    seatIds: string[],
    dateISO: string,
    token: string,
  ): Promise<LockOutcome> {
    const keys = seatIds.map(seatId => this.lockKey(concertId, dateISO, seatId));
    const ttlMs = String(TICKET_BOOKING.LOCK_TTL_SECONDS * 1000);
    const deadline = Date.now() + TICKET_BOOKING.LOCK_WAIT_MS;

    for (let attempt = 0; ; attempt++) {
      const outcome = await this.runRedis<number | null>(
        () =>
          this.redis.eval(
            ACQUIRE_LOCKS_SCRIPT,
            keys.length,
            ...keys,
            token,
            ttlMs,
          ) as Promise<number>,
        null,
      );

      // Redis unavailable: carry on unlocked and let the database arbitrate.
      if (outcome === null) {
        return { blockedSeatId: null, locked: false };
      }

      if (outcome === 0) {
        return { blockedSeatId: null, locked: true };
      }

      if (Date.now() >= deadline) {
        return { blockedSeatId: seatIds[outcome - 1], locked: true };
      }

      await sleep(backoffDelay(attempt));
    }
  }

  /** Release the locks this request acquired, if any. */
  private async releaseSeatLocks(
    concertId: string,
    seatIds: string[],
    dateISO: string,
    token: string,
  ): Promise<void> {
    const keys = seatIds.map(seatId => this.lockKey(concertId, dateISO, seatId));
    await this.runRedis(
      () => this.redis.eval(RELEASE_LOCKS_SCRIPT, keys.length, ...keys, token),
      0,
    );
  }

  /**
   * Turn a completed record into a replayed BookingResult. Returns null when
   * the record cannot be replayed — no tickets stored, or one of them was
   * cancelled since — in which case the caller books again under the same key.
   */
  private async replayCompleted(record: IdempotencyRecordRow): Promise<BookingResult | null> {
    if (record.status !== IDEMPOTENCY_STATUS.COMPLETED || record.ticketIds.length === 0) {
      return null;
    }

    const tickets = await this.ticketRepository.findByIds(record.ticketIds);
    if (tickets.length !== record.ticketIds.length) {
      return null;
    }

    return {
      success: true,
      message: bookedMessage(tickets.length),
      tickets,
      statusCode: 200,
      replayed: true,
    };
  }

  /**
   * Claim the idempotency key for this request, or settle the request from the
   * record that already exists.
   *
   * The claim is a durable row, not a cache entry: a retry stays correct
   * through a Redis loss, a failover or a restart. Waiting is bounded by
   * CLAIM_WAIT_MS — a duplicate that cannot be settled in time gets 409 and
   * retries against the completed record.
   */
  private async claimIdempotencyKey(
    userId: string,
    idempotencyKey: string,
    fingerprint: string,
  ): Promise<ClaimOutcome> {
    const deadline = Date.now() + TICKET_BOOKING.CLAIM_WAIT_MS;
    const token = randomUUID();

    for (let attempt = 0; ; attempt++) {
      const now = new Date();
      const existing = await this.ticketRepository.findIdempotencyRecord(userId, idempotencyKey);

      if (!existing) {
        try {
          const record = await this.ticketRepository.createIdempotencyClaim({
            userId,
            key: idempotencyKey,
            fingerprint,
            claimToken: token,
            claimExpiresAt: new Date(
              now.getTime() + TICKET_BOOKING.IDEMPOTENCY_CLAIM_TTL_SECONDS * 1000,
            ),
            expiresAt: new Date(
              now.getTime() + TICKET_BOOKING.IDEMPOTENCY_CLAIM_TTL_SECONDS * 1000,
            ),
          });
          return { claimed: true, claim: { id: record.id, token } };
        } catch (error) {
          if (!isUniqueViolation(error)) {
            throw error;
          }
          // Another request claimed the key first — re-read and decide.
          if (Date.now() >= deadline) {
            return { claimed: false, result: this.bookingInProgress() };
          }
          continue;
        }
      }

      const recordExpired = existing.expiresAt.getTime() <= now.getTime();
      const claimExpired = existing.claimExpiresAt.getTime() <= now.getTime();

      if (!recordExpired) {
        if (existing.status === IDEMPOTENCY_STATUS.COMPLETED) {
          if (existing.fingerprint !== fingerprint) {
            return { claimed: false, result: this.idempotencyConflict() };
          }

          const replay = await this.replayCompleted(existing);
          if (replay) {
            return { claimed: false, result: replay };
          }
          // A ticket of the stored booking was cancelled: drop the stale
          // record and book again under the same key.
          await this.ticketRepository.deleteCompletedIdempotencyRecord(existing.id);
          continue;
        }

        if (!claimExpired) {
          // Another request with this key is still working.
          if (existing.fingerprint !== fingerprint) {
            return { claimed: false, result: this.idempotencyConflict() };
          }

          if (Date.now() >= deadline) {
            return { claimed: false, result: this.bookingInProgress() };
          }
          await sleep(backoffDelay(attempt));
          continue;
        }
      }

      // Either the record is past its expiry or its owner died mid-booking:
      // take it over. Both updates are compare-and-set, so only one contender
      // wins and the loser re-reads.
      const takeover = {
        id: existing.id,
        now,
        fingerprint,
        claimToken: token,
        claimExpiresAt: new Date(
          now.getTime() + TICKET_BOOKING.IDEMPOTENCY_CLAIM_TTL_SECONDS * 1000,
        ),
        expiresAt: new Date(now.getTime() + TICKET_BOOKING.IDEMPOTENCY_CLAIM_TTL_SECONDS * 1000),
      };
      const taken = recordExpired
        ? await this.ticketRepository.replaceExpiredIdempotencyRecord(takeover)
        : await this.ticketRepository.takeOverStaleIdempotencyClaim(takeover);

      if (taken) {
        return { claimed: true, claim: { id: existing.id, token } };
      }

      if (Date.now() >= deadline) {
        return { claimed: false, result: this.bookingInProgress() };
      }
    }
  }

  private bookingInProgress(): BookingResult {
    return { success: false, message: ERROR.BOOKING_IN_PROGRESS, statusCode: 409 };
  }

  private idempotencyConflict(): BookingResult {
    return { success: false, message: ERROR.IDEMPOTENCY_KEY_CONFLICT, statusCode: 409 };
  }

  /** Why the wallet could not cover a booking, for a 402 response. */
  private async balanceError(userId: string, totalCents: number): Promise<BalanceError> {
    const walletBalanceCents = await this.ticketRepository.findWalletBalance(userId);
    return { totalCents, walletBalanceCents };
  }

  /** Attach the concert name and seat coordinates the seat lookup already fetched. */
  private toTicketRecords(
    created: CreatedTicketRow[],
    seatsById: Map<string, SeatForBooking>,
    seatIds: string[],
  ): TicketRecord[] {
    const bySeatId = new Map(created.map(ticket => [ticket.seatId, ticket]));

    return seatIds.flatMap(seatId => {
      const ticket = bySeatId.get(seatId);
      if (!ticket) {
        return [];
      }

      const seat = seatsById.get(seatId);
      return [
        {
          ...ticket,
          concert: seat?.concert ? { name: seat.concert.name } : null,
          seat: seat ? { row: seat.row, col: seat.col } : null,
        },
      ];
    });
  }

  /**
   * Book one or more seats for one showtime, all-or-nothing: either every
   * requested seat is booked or none is. The booking user is identified by
   * `input.email` (there is no authentication), and the total price of the
   * seats is charged to their prepaid wallet.
   *
   * ## Why this order prevents double-booking
   *
   * Every step is ordered so a race is caught as early — and as cheaply — as
   * possible, with the only guarantee that cannot be bypassed saved for last:
   *
   *   1. **Idempotency claim** (durable, compare-and-set). A retried request
   *      cannot become a second booking: only one copy of a request can own
   *      its key, and a completed claim replays the stored tickets instead.
   *   2. **One seat query.** Seats that do not exist, belong to another
   *      concert, are inactive or already sold are rejected here — one
   *      indexed read, before any lock wait.
   *   3. **Hold check.** A seat another user is holding (2-minute checkout)
   *      is refused here, so a visible checkout cannot be snatched from
   *      under them. Advisory only — falls back to "no holds known" when
   *      Redis is unavailable.
   *   4. **Atomic seat locks.** All seats are locked by one Lua call: either
   *      every seat is free and locked, or nothing is locked. Two users
   *      racing for overlapping seats cannot both pass this step.
   *   5. **One transaction: charge + insert + complete the claim.** The
   *      wallet charge is conditional (`balance >= total`), the ticket
   *      insert is a single multi-row statement, and the unique constraint
   *      on (seatId, date) is the final arbiter — even a request that
   *      slipped past every layer above is rejected here, and the whole
   *      transaction rolls back.
   *
   * Steps 2-4 are optimisations for fast, friendly failures; step 1 and the
   * constraint in step 5 are what correctness actually rests on. See
   * DOUBLE_BOOKING.md for a live demonstration of each race.
   *
   * @returns one 201 per winning booking; 409 for every loser of a race;
   *          402 when the wallet cannot cover the total.
   */
  async bookTicket(input: BookTicketInputTypes, idempotencyKey: string): Promise<BookingResult> {
    const userId = await this.findUserIdByEmail(input.email);
    if (!userId) {
      return { success: false, message: ERROR.USER_NOT_FOUND, statusCode: 404 };
    }

    const dateISO = new Date(input.date).toISOString();
    const fingerprint = this.fingerprint(userId, input, dateISO);

    const outcome = await this.claimIdempotencyKey(userId, idempotencyKey, fingerprint);
    if (!outcome.claimed) {
      return outcome.result;
    }
    const { claim } = outcome;

    // From here this request owns the idempotency key. On any failure the
    // claim is released (finally below) so the client may retry with the same
    // key; on success it is completed inside the booking transaction.
    let completed = false;

    try {
      const seats = await this.ticketRepository.findSeatsForBooking(input.seatIds, input.date);
      const seatsById = new Map(seats.map(seat => [seat.id, seat]));

      const allSeatsBelongToConcert =
        seats.length === input.seatIds.length &&
        seats.every(seat => seat.concertId === input.concertId);
      if (!allSeatsBelongToConcert) {
        return { success: false, message: ERROR.SEAT_NOT_FOUND, statusCode: 404 };
      }

      if (seats.some(seat => !seat.concert?.currentActive)) {
        return { success: false, message: ERROR.CONCERT_NOT_ACTIVE, statusCode: 409 };
      }

      const alreadyBooked = input.seatIds.filter(seatId => seatsById.get(seatId)?.booked);
      if (alreadyBooked.length > 0) {
        return {
          success: false,
          message: seatsTakenMessage(input.seatIds.length),
          statusCode: 409,
          conflictingSeatIds: alreadyBooked,
        };
      }

      // Holds are advisory but honoured on both sides: another user's active
      // hold blocks this booking, while this user's own (or missing) holds
      // never do. Redis being unavailable degrades to "no holds known".
      const holdOwners = await this.seatHoldService.findHoldOwners(
        input.concertId,
        input.date,
        input.seatIds,
      );
      const heldByOthers = input.seatIds.filter(seatId => {
        const owner = holdOwners.get(seatId);
        return owner !== undefined && owner !== userId;
      });
      if (heldByOthers.length > 0) {
        return {
          success: false,
          message: ERROR.SEATS_HELD_BY_OTHERS,
          statusCode: 409,
          conflictingSeatIds: heldByOthers,
        };
      }

      const lockToken = randomUUID();
      const locks = await this.acquireSeatLocks(input.concertId, input.seatIds, dateISO, lockToken);

      try {
        if (locks.blockedSeatId) {
          return {
            success: false,
            message: seatsTakenMessage(input.seatIds.length),
            statusCode: 409,
            conflictingSeatIds: [locks.blockedSeatId],
          };
        }

        // What the booking costs: one price per seat from its tier, summed.
        const seatPrices = input.seatIds.map(seatId => seatPriceOf(seatsById.get(seatId)!));
        const totalCents = seatPrices.reduce((sum, seat) => sum + seat.priceCents, 0);

        let created: CreatedTicketRow[];
        try {
          created = await this.ticketRepository.createTickets({
            userId,
            concertId: input.concertId,
            seatIds: input.seatIds,
            seatPrices,
            totalCents,
            date: input.date,
            claim,
          });
        } catch (error) {
          // Lost the race at the database despite the locks (e.g. a lock
          // expired mid-request, or Redis was unavailable): the unique
          // constraint rejects the duplicate and the single insert statement
          // books no seat at all.
          if (isUniqueViolation(error)) {
            return {
              success: false,
              message: seatsTakenMessage(input.seatIds.length),
              statusCode: 409,
            };
          }

          // The claim expired and another request took the key over while we
          // were booking; the transaction rolled back, so nothing was sold.
          if (error instanceof ClaimLostError) {
            return this.bookingInProgress();
          }

          // The wallet cannot cover the booking; the conditional charge
          // matched nothing and the transaction rolled back.
          if (error instanceof InsufficientBalanceError) {
            return {
              success: false,
              message: ERROR.INSUFFICIENT_BALANCE,
              statusCode: 402,
              balanceError: await this.balanceError(userId, totalCents),
            };
          }

          throw error;
        }

        completed = true;
        const tickets = this.toTicketRecords(created, seatsById, input.seatIds);

        // The seats are sold — the holder's checkout holds on them are moot.
        await this.seatHoldService.releaseHoldsForUser(
          userId,
          input.concertId,
          input.date,
          input.seatIds,
        );

        return {
          success: true,
          message: bookedMessage(tickets.length),
          tickets,
          statusCode: 201,
          degraded: !locks.locked,
        };
      } finally {
        if (locks.locked) {
          await this.releaseSeatLocks(input.concertId, input.seatIds, dateISO, lockToken);
        }
      }
    } finally {
      if (!completed) {
        await this.ticketRepository.releaseIdempotencyClaim(claim.id, claim.token);
      }
    }
  }

  async getTicketById(email: string, ticketId: string) {
    const userId = await this.findUserIdByEmail(email);
    if (!userId) {
      return unifiedResponse(false, ERROR.USER_NOT_FOUND);
    }

    const ticket = await this.ticketRepository.findById(ticketId);

    if (!ticket) {
      return unifiedResponse(false, ERROR.TICKET_NOT_FOUND);
    }
    if (ticket.userId !== userId) {
      return unifiedResponse(false, ERROR.TICKET_ACCESS_FORBIDDEN);
    }

    return unifiedResponse(true, SUCCESS.TICKET_FOUND, ticket);
  }

  async getMyTickets(email: string) {
    const userId = await this.findUserIdByEmail(email);
    if (!userId) {
      return unifiedResponse(false, ERROR.USER_NOT_FOUND);
    }

    const tickets = await this.ticketRepository.findByUser(userId);
    return unifiedResponse(true, SUCCESS.TICKETS_FOUND, tickets);
  }

  /**
   * Cancel a ticket: the seat is freed for the showtime and the price paid is
   * refunded to the owner's wallet, atomically.
   */
  async cancelTicket(email: string, ticketId: string) {
    const userId = await this.findUserIdByEmail(email);
    if (!userId) {
      return unifiedResponse(false, ERROR.USER_NOT_FOUND);
    }

    const ticket = await this.ticketRepository.findById(ticketId);

    if (!ticket) {
      return unifiedResponse(false, ERROR.TICKET_NOT_FOUND);
    }
    if (ticket.userId !== userId) {
      return unifiedResponse(false, ERROR.TICKET_ACCESS_FORBIDDEN);
    }

    const cancelledTicket = await this.ticketRepository.cancelTicket(ticketId);
    return unifiedResponse(true, SUCCESS.TICKET_CANCELLED, cancelledTicket);
  }
}

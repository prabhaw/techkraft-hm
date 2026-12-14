import type { Redis } from 'ioredis';

import { SEAT_HOLD, TICKET_BOOKING } from '../../../constants/config.constants.js';
import { ERROR, SUCCESS } from '../../../constants/messages.js';
import { CircuitBreaker } from '../../../utils/circuit-breaker.js';
import { TicketRepository } from '../repositories/ticket.repository.js';
import type { HoldResult, HoldSeatsInputTypes } from '../types/ticket.types.js';

/**
 * Hold every requested seat that is not held by someone else, refreshing the
 * ones this user already holds. A seat held by another user blocks the whole
 * call, so a hold is always all-or-nothing like a booking.
 */
const HOLD_SEATS_SCRIPT = `
for i = 1, #KEYS do
  local value = redis.call('get', KEYS[i])
  if value and value ~= ARGV[1] then
    return i
  end
end
for i = 1, #KEYS do
  redis.call('set', KEYS[i], ARGV[1], 'PX', ARGV[2])
end
return 0
`;

/**
 * Release every hold this user still owns, returning the keys that were
 * actually released. Comparing the stored owner prevents deleting a hold that
 * expired and was taken over by someone else.
 */
const RELEASE_HOLDS_SCRIPT = `
local released = {}
for i = 1, #KEYS do
  if redis.call('get', KEYS[i]) == ARGV[1] then
    redis.call('del', KEYS[i])
    released[#released + 1] = KEYS[i]
  end
end
return released
`;

/**
 * Two-minute seat holds for the booking UI.
 *
 * Selecting a seat in the checkout holds it in Redis with a TTL: other users
 * see it as unavailable while the holder finishes the booking, and the hold
 * disappears by itself if they never do. Holds are advisory — booking is still
 * arbitrated by the seat locks and the database unique constraint — so Redis
 * being unavailable degrades gracefully to "no holds" instead of failing.
 */
export class SeatHoldService {
  private readonly redisBreaker = new CircuitBreaker(
    TICKET_BOOKING.REDIS_FAILURE_THRESHOLD,
    TICKET_BOOKING.REDIS_FAILURE_COOLDOWN_MS,
  );

  constructor(
    private readonly ticketRepository: TicketRepository,
    private readonly redis: Redis,
  ) {}

  /**
   * Redis key for the hold on one seat at one showtime. The `{concertId:date}`
   * hash tag keeps every hold of a show in one Redis Cluster slot, which the
   * multi-key scripts above require. The value is the holding user's id.
   */
  private holdKey(concertId: string, dateISO: string, seatId: string): string {
    return `ticket:hold:{${concertId}:${dateISO}}:${seatId}`;
  }

  /** Run a Redis operation, falling back when Redis is unhealthy. */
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

  /** Resolve a user id from an email; null when no user has that email. */
  private async findUserIdByEmail(email: string): Promise<string | null> {
    const user = await this.ticketRepository.findUserByEmail(email);
    return user?.id ?? null;
  }

  /**
   * Hold the given seats for the user, all-or-nothing, for SEAT_HOLD TTL.
   *
   * Re-holding seats the user already holds refreshes their expiry, so the UI
   * can call this every time the selection changes without special casing.
   */
  async holdSeats(input: HoldSeatsInputTypes): Promise<HoldResult> {
    const userId = await this.findUserIdByEmail(input.email);
    if (!userId) {
      return { success: false, message: ERROR.USER_NOT_FOUND, statusCode: 404 };
    }

    // The same seat facts a booking checks: the seats exist, belong to this
    // concert, the show is bookable, and nothing is sold yet.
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
        message: alreadyBooked.length > 1 ? ERROR.SEATS_ALREADY_BOOKED : ERROR.SEAT_ALREADY_BOOKED,
        statusCode: 409,
        conflictingSeatIds: alreadyBooked,
      };
    }

    const dateISO = new Date(input.date).toISOString();
    const keys = input.seatIds.map(seatId => this.holdKey(input.concertId, dateISO, seatId));
    const ttlMs = String(SEAT_HOLD.TTL_SECONDS * 1000);

    const blockedPosition = await this.runRedis<number | null>(
      () =>
        this.redis.eval(HOLD_SEATS_SCRIPT, keys.length, ...keys, userId, ttlMs) as Promise<number>,
      null,
    );

    // Redis unavailable: the hold cannot be enforced, but the booking itself
    // stays safe (locks + unique constraint), so the UI is allowed to proceed.
    if (blockedPosition === null || blockedPosition === 0) {
      const expiresAt = new Date(Date.now() + SEAT_HOLD.TTL_SECONDS * 1000).toISOString();
      return {
        success: true,
        message: input.seatIds.length > 1 ? SUCCESS.SEATS_HELD : SUCCESS.SEAT_HELD,
        statusCode: 200,
        heldSeatIds: input.seatIds,
        expiresAt,
        degraded: blockedPosition === null,
      };
    }

    // Another user is holding one of the seats.
    return {
      success: false,
      message: ERROR.SEATS_HELD_BY_OTHERS,
      statusCode: 409,
      conflictingSeatIds: [input.seatIds[blockedPosition - 1]],
    };
  }

  /**
   * Release this user's holds on the given seats. Expired or missing holds are
   * not an error — the seats are simply free again, and only the holds that
   * still existed are reported as released.
   */
  async releaseHolds(input: HoldSeatsInputTypes): Promise<HoldResult> {
    const userId = await this.findUserIdByEmail(input.email);
    if (!userId) {
      return { success: false, message: ERROR.USER_NOT_FOUND, statusCode: 404 };
    }

    const dateISO = new Date(input.date).toISOString();
    const prefix = `ticket:hold:{${input.concertId}:${dateISO}}:`;
    const keys = input.seatIds.map(seatId => this.holdKey(input.concertId, dateISO, seatId));

    const releasedKeys = await this.runRedis<string[]>(
      () =>
        this.redis.eval(RELEASE_HOLDS_SCRIPT, keys.length, ...keys, userId) as Promise<string[]>,
      [],
    );

    return {
      success: true,
      message: SUCCESS.SEAT_HOLDS_RELEASED,
      statusCode: 200,
      releasedSeatIds: releasedKeys.map(key => key.slice(prefix.length)),
    };
  }

  /**
   * Seats with an active hold for the showtime, whoever holds them — the seat
   * map shows these as unavailable. Empty when Redis is unavailable.
   */
  async listHeldSeatIds(concertId: string, date: Date): Promise<string[]> {
    const dateISO = new Date(date).toISOString();
    const prefix = `ticket:hold:{${concertId}:${dateISO}}:`;

    const keys = await this.runRedis<string[] | null>(() => this.redis.keys(`${prefix}*`), null);
    if (!keys) {
      return [];
    }

    return keys.map(key => key.slice(prefix.length));
  }

  /**
   * Owner of each requested seat's hold, keyed by seat id. Seats without a
   * hold (or when Redis is unavailable) are absent from the map. Used by the
   * booking to refuse a seat another user is still deciding on.
   */
  async findHoldOwners(
    concertId: string,
    date: Date,
    seatIds: string[],
  ): Promise<Map<string, string>> {
    if (seatIds.length === 0) {
      return new Map();
    }

    const dateISO = new Date(date).toISOString();
    const keys = seatIds.map(seatId => this.holdKey(concertId, dateISO, seatId));

    const owners = await this.runRedis<(string | null)[] | null>(
      () => this.redis.mget(...keys),
      null,
    );
    if (!owners) {
      return new Map();
    }

    return new Map(
      seatIds
        .map((seatId, index) => [seatId, owners[index]] as const)
        .filter((entry): entry is readonly [string, string] => entry[1] !== null),
    );
  }

  /**
   * Best-effort release of one user's holds after their booking succeeded:
   * the seats are sold now, so the holds are moot. Swallows Redis errors —
   * the TTL cleans up anyway.
   */
  async releaseHoldsForUser(
    userId: string,
    concertId: string,
    date: Date,
    seatIds: string[],
  ): Promise<void> {
    if (seatIds.length === 0) {
      return;
    }

    const dateISO = new Date(date).toISOString();
    const keys = seatIds.map(seatId => this.holdKey(concertId, dateISO, seatId));

    await this.runRedis<number | string[]>(
      () =>
        this.redis.eval(RELEASE_HOLDS_SCRIPT, keys.length, ...keys, userId) as Promise<
          number | string[]
        >,
      0,
    );
  }
}

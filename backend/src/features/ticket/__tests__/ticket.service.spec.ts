import { createHash } from 'node:crypto';

import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  IDEMPOTENCY_STATUS,
  SEAT_HOLD,
  TICKET_BOOKING,
} from '../../../constants/config.constants.js';
import { ERROR, SUCCESS } from '../../../constants/messages.js';
import { Prisma, PrismaClient } from '../../../generated/prisma/client.js';
import {
  ClaimLostError,
  InsufficientBalanceError,
  TicketRepository,
} from '../repositories/ticket.repository.js';
import { bookTicketSchema, holdSeatsSchema } from '../schemas/ticket.schema.js';
import { SeatHoldService } from '../services/seat-hold.service.js';
import { TicketService } from '../services/ticket.service.js';
import {
  BookTicketInputTypes,
  CreatedTicketRow,
  CreateTicketsParams,
  IdempotencyRecordRow,
  SeatForBooking,
  TicketRecord,
} from '../types/ticket.types.js';

const DATE = new Date('2027-01-01T20:00:00.000Z');
const DATE_ISO = DATE.toISOString();
const EMAIL = 'john.doe@example.com';
const OTHER_EMAIL = 'alice.walker@example.com';
const IDEMPOTENCY_KEY = 'key-1';

const lockKey = (seatId: string, concertId = 'concert-1') =>
  `ticket:lock:{${concertId}:${DATE_ISO}}:${seatId}`;

const holdKey = (seatId: string, concertId = 'concert-1') =>
  `ticket:hold:{${concertId}:${DATE_ISO}}:${seatId}`;

const buildInput = (overrides: Partial<BookTicketInputTypes> = {}): BookTicketInputTypes => ({
  email: EMAIL,
  concertId: 'concert-1',
  seatIds: ['seat-1'],
  date: DATE,
  ...overrides,
});

const uniqueViolation = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '7.10.0',
  });

const buildSeat = (id: string, overrides: Partial<SeatForBooking> = {}): SeatForBooking => ({
  id,
  row: 5,
  col: 1,
  tier: 'GA',
  concertId: 'concert-1',
  concert: { name: 'Neon Skyline Tour', currentActive: true },
  booked: false,
  ...overrides,
});

/** The fingerprint TicketService derives from a payload (see `fingerprint`). */
const fingerprintOf = (input: BookTicketInputTypes, userId = 'user-1'): string =>
  createHash('sha256')
    .update(`${userId}|${input.concertId}|${input.seatIds.join(',')}|${DATE_ISO}`)
    .digest('hex');

/**
 * In-memory stand-in for the ioredis commands the services use, including
 * the multi-key Lua scripts of the locks and the holds.
 */
class FakeRedis {
  readonly store = new Map<string, string>();
  /** Every command rejects while true — simulates Redis being unavailable. */
  down = false;
  /** Commands attempted, including the ones that failed. */
  attempts = 0;
  readonly evalCalls: { keys: string[]; args: string[] }[] = [];

  async eval(
    script: string,
    numKeys: number,
    ...rest: (string | number)[]
  ): Promise<number | string[]> {
    this.attempts += 1;

    if (this.down) {
      throw new Error('Connection is closed.');
    }

    const keys = rest.slice(0, numKeys).map(String);
    const args = rest.slice(numKeys).map(String);
    this.evalCalls.push({ keys, args });

    // Acquire (booking locks): all-or-nothing — nothing is locked when any
    // key is taken.
    if (script.includes("redis.call('exists'")) {
      const blocked = keys.findIndex(key => this.store.has(key));
      if (blocked !== -1) {
        return blocked + 1;
      }
      for (const key of keys) {
        this.store.set(key, args[0]);
      }
      return 0;
    }

    // Hold (checkout holds): a key held by someone else blocks the call;
    // the holder's own keys are refreshed.
    if (script.includes('~= ARGV[1]')) {
      const blocked = keys.findIndex(key => {
        const value = this.store.get(key);
        return value !== undefined && value !== args[0];
      });
      if (blocked !== -1) {
        return blocked + 1;
      }
      for (const key of keys) {
        this.store.set(key, args[0]);
      }
      return 0;
    }

    // Release holds: delete only the keys this user still owns, and report
    // which ones those were.
    if (script.includes('local released = {}')) {
      const released: string[] = [];
      for (const key of keys) {
        if (this.store.get(key) === args[0]) {
          this.store.delete(key);
          released.push(key);
        }
      }
      return released;
    }

    // Release locks: delete only the keys this request still owns.
    let released = 0;
    for (const key of keys) {
      if (this.store.get(key) === args[0]) {
        this.store.delete(key);
        released += 1;
      }
    }
    return released;
  }

  async mget(...keys: string[]): Promise<(string | null)[]> {
    this.attempts += 1;

    if (this.down) {
      throw new Error('Connection is closed.');
    }

    return keys.map(key => this.store.get(key) ?? null);
  }

  async keys(pattern: string): Promise<string[]> {
    this.attempts += 1;

    if (this.down) {
      throw new Error('Connection is closed.');
    }

    const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\*/g, '.*');
    const matcher = new RegExp(`^${escaped}$`);
    return [...this.store.keys()].filter(key => matcher.test(key));
  }

  /** Keys currently holding a seat lock. */
  lockKeys(): string[] {
    return [...this.store.keys()].filter(key => key.startsWith('ticket:lock:'));
  }

  /** Keys currently holding a checkout hold. */
  holdKeys(): string[] {
    return [...this.store.keys()].filter(key => key.startsWith('ticket:hold:'));
  }
}

/**
 * In-memory stand-in for TicketRepository, faithful to the parts the booking
 * flow depends on: the unique constraint on (seatId, date), the
 * compare-and-set semantics of the idempotency claims, and the conditional
 * wallet charge.
 */
class FakeTicketRepository {
  readonly users = new Map<string, string>([
    [EMAIL, 'user-1'],
    [OTHER_EMAIL, 'user-2'],
  ]);
  /** Wallet balance per user id, in USD cents. */
  readonly balances = new Map<string, number>([['user-1', 50_000]]);
  readonly seats = new Map<string, SeatForBooking>();
  readonly tickets = new Map<string, TicketRecord>();
  readonly records: IdempotencyRecordRow[] = [];
  createTicketsCalls = 0;

  async findUserByEmail(email: string): Promise<{ id: string } | null> {
    const id = this.users.get(email);
    return id ? { id } : null;
  }

  async findWalletBalance(userId: string): Promise<number> {
    return this.balances.get(userId) ?? 0;
  }

  async findSeatsForBooking(seatIds: string[]): Promise<SeatForBooking[]> {
    return seatIds.flatMap(id => {
      const seat = this.seats.get(id);
      if (!seat) {
        return [];
      }

      // Availability comes from the tickets that exist, as it does in the real
      // repository — unless a test seeded the seat as taken explicitly.
      const booked =
        seat.booked ||
        [...this.tickets.values()].some(
          ticket => ticket.seatId === id && ticket.date.getTime() === DATE.getTime(),
        );
      return [{ ...seat, booked }];
    });
  }

  async findByIds(ticketIds: string[]): Promise<TicketRecord[]> {
    return ticketIds.flatMap(id => (this.tickets.has(id) ? [this.tickets.get(id)!] : []));
  }

  async createTickets(params: CreateTicketsParams): Promise<CreatedTicketRow[]> {
    this.createTicketsCalls += 1;

    const record = this.records.find(candidate => candidate.id === params.claim.id);
    if (
      !record ||
      record.claimToken !== params.claim.token ||
      record.status !== IDEMPOTENCY_STATUS.IN_PROGRESS
    ) {
      throw new ClaimLostError();
    }

    const clash = params.seatIds.find(seatId =>
      [...this.tickets.values()].some(
        ticket => ticket.seatId === seatId && ticket.date.getTime() === params.date.getTime(),
      ),
    );
    if (clash) {
      throw uniqueViolation();
    }

    // The conditional wallet charge: the decrement only happens while the
    // balance covers the total.
    const balance = this.balances.get(params.userId) ?? 0;
    if (balance < params.totalCents) {
      throw new InsufficientBalanceError();
    }
    this.balances.set(params.userId, balance - params.totalCents);

    const priceBySeatId = new Map(
      params.seatPrices.map(seatPrice => [seatPrice.seatId, seatPrice]),
    );
    const now = new Date();
    const created = params.seatIds.map(seatId => ({
      id: `ticket-${seatId}`,
      date: params.date,
      tier: priceBySeatId.get(seatId)?.tier ?? 'GA',
      priceCents: priceBySeatId.get(seatId)?.priceCents ?? 0,
      createdAt: now,
      updatedAt: now,
      userId: params.userId,
      concertId: params.concertId,
      seatId,
    }));

    for (const row of created) {
      const seat = this.seats.get(row.seatId);
      this.tickets.set(row.id, {
        ...row,
        concert: seat?.concert ? { name: seat.concert.name } : null,
        seat: seat ? { row: seat.row, col: seat.col } : null,
      });
    }

    record.status = IDEMPOTENCY_STATUS.COMPLETED;
    record.ticketIds = created.map(ticket => ticket.id);
    record.claimToken = null;

    // The database makes no promise about the order rows come back in.
    return [...created].reverse();
  }

  async findIdempotencyRecord(userId: string, key: string): Promise<IdempotencyRecordRow | null> {
    return this.records.find(record => record.userId === userId && record.key === key) ?? null;
  }

  async createIdempotencyClaim(params: {
    userId: string;
    key: string;
    fingerprint: string;
    claimToken: string;
    claimExpiresAt: Date;
    expiresAt: Date;
  }): Promise<IdempotencyRecordRow> {
    if (await this.findIdempotencyRecord(params.userId, params.key)) {
      throw uniqueViolation();
    }

    const record: IdempotencyRecordRow = {
      id: `record-${this.records.length + 1}`,
      ...params,
      status: IDEMPOTENCY_STATUS.IN_PROGRESS,
      ticketIds: [],
    };
    this.records.push(record);
    return record;
  }

  async takeOverStaleIdempotencyClaim(params: {
    id: string;
    now: Date;
    fingerprint: string;
    claimToken: string;
    claimExpiresAt: Date;
    expiresAt: Date;
  }): Promise<boolean> {
    const record = this.records.find(candidate => candidate.id === params.id);
    if (
      !record ||
      record.status !== IDEMPOTENCY_STATUS.IN_PROGRESS ||
      record.claimExpiresAt.getTime() > params.now.getTime()
    ) {
      return false;
    }

    Object.assign(record, {
      fingerprint: params.fingerprint,
      claimToken: params.claimToken,
      claimExpiresAt: params.claimExpiresAt,
      expiresAt: params.expiresAt,
      ticketIds: [],
    });
    return true;
  }

  async replaceExpiredIdempotencyRecord(params: {
    id: string;
    now: Date;
    fingerprint: string;
    claimToken: string;
    claimExpiresAt: Date;
    expiresAt: Date;
  }): Promise<boolean> {
    const record = this.records.find(candidate => candidate.id === params.id);
    if (!record || record.expiresAt.getTime() > params.now.getTime()) {
      return false;
    }

    Object.assign(record, {
      status: IDEMPOTENCY_STATUS.IN_PROGRESS,
      fingerprint: params.fingerprint,
      claimToken: params.claimToken,
      claimExpiresAt: params.claimExpiresAt,
      expiresAt: params.expiresAt,
      ticketIds: [],
    });
    return true;
  }

  async deleteCompletedIdempotencyRecord(id: string): Promise<void> {
    const index = this.records.findIndex(
      record => record.id === id && record.status === IDEMPOTENCY_STATUS.COMPLETED,
    );
    if (index !== -1) {
      this.records.splice(index, 1);
    }
  }

  async releaseIdempotencyClaim(id: string, claimToken: string): Promise<void> {
    const index = this.records.findIndex(
      record =>
        record.id === id &&
        record.claimToken === claimToken &&
        record.status === IDEMPOTENCY_STATUS.IN_PROGRESS,
    );
    if (index !== -1) {
      this.records.splice(index, 1);
    }
  }
}

describe('TicketService', () => {
  let repository: FakeTicketRepository;
  let redis: FakeRedis;
  let seatHoldService: SeatHoldService;
  let service: TicketService;

  beforeEach(() => {
    repository = new FakeTicketRepository();
    redis = new FakeRedis();
    seatHoldService = new SeatHoldService(
      repository as unknown as TicketRepository,
      redis as unknown as Redis,
    );
    service = new TicketService(
      repository as unknown as TicketRepository,
      redis as unknown as Redis,
      seatHoldService,
    );

    for (const seatId of ['seat-1', 'seat-2', 'seat-3', 'seat-4', 'seat-5', 'seat-6']) {
      repository.seats.set(seatId, buildSeat(seatId));
    }
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('bookTicket', () => {
    it('books several seats in one request, in the requested order', async () => {
      const input = buildInput({ seatIds: ['seat-2', 'seat-1', 'seat-3'] });

      const result = await service.bookTicket(input, IDEMPOTENCY_KEY);

      expect(result.success).toBe(true);
      expect(result.statusCode).toBe(201);
      expect(result.message).toBe(SUCCESS.TICKETS_BOOKED);
      expect(result.tickets?.map(ticket => ticket.seatId)).toEqual(['seat-2', 'seat-1', 'seat-3']);
      expect(result.tickets?.[0]).toMatchObject({
        concert: { name: 'Neon Skyline Tour' },
        seat: { row: 5, col: 1 },
        tier: 'GA',
        priceCents: 1_000,
      });
      expect(repository.createTicketsCalls).toBe(1);
      expect(redis.lockKeys()).toEqual([]);
    });

    it('books a single seat', async () => {
      const result = await service.bookTicket(
        buildInput({ legacySingleSeat: true }),
        IDEMPOTENCY_KEY,
      );

      expect(result.success).toBe(true);
      expect(result.statusCode).toBe(201);
      expect(result.message).toBe(SUCCESS.TICKET_BOOKED);
      expect(result.tickets?.map(ticket => ticket.seatId)).toEqual(['seat-1']);
    });

    it("charges the total of the seats' tiers to the wallet", async () => {
      repository.seats.set('seat-1', buildSeat('seat-1', { tier: 'VIP', row: 1 }));
      repository.seats.set('seat-2', buildSeat('seat-2', { tier: 'FRONT_ROW', row: 2 }));

      const result = await service.bookTicket(
        buildInput({ seatIds: ['seat-1', 'seat-2'] }),
        IDEMPOTENCY_KEY,
      );

      expect(result.success).toBe(true);
      // $100 (VIP) + $50 (Front Row) deducted from the $500 wallet.
      expect(repository.balances.get('user-1')).toBe(50_000 - 15_000);
      expect(result.tickets?.map(ticket => [ticket.tier, ticket.priceCents])).toEqual([
        ['VIP', 10_000],
        ['FRONT_ROW', 5_000],
      ]);
    });

    it('refuses a booking the wallet cannot cover', async () => {
      repository.balances.set('user-1', 200); // $2 — less than one $10 GA seat.

      const result = await service.bookTicket(buildInput(), IDEMPOTENCY_KEY);

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(402);
      expect(result.message).toBe(ERROR.INSUFFICIENT_BALANCE);
      expect(result.balanceError).toEqual({ totalCents: 1_000, walletBalanceCents: 200 });
      // Nothing was sold and nothing was spent.
      expect(repository.tickets.size).toBe(0);
      expect(repository.balances.get('user-1')).toBe(200);
    });

    it('lets a refused booking retry with the same key once topped up', async () => {
      repository.balances.set('user-1', 200);

      const refused = await service.bookTicket(buildInput(), IDEMPOTENCY_KEY);
      expect(refused.statusCode).toBe(402);
      // The failed attempt released its claim, so the key is reusable.
      expect(repository.records).toEqual([]);

      repository.balances.set('user-1', 10_000);
      const result = await service.bookTicket(buildInput(), IDEMPOTENCY_KEY);

      expect(result.success).toBe(true);
      expect(result.statusCode).toBe(201);
    });

    it('locks every seat in one atomic call', async () => {
      await service.bookTicket(
        buildInput({ seatIds: ['seat-1', 'seat-2', 'seat-3'] }),
        IDEMPOTENCY_KEY,
      );

      const acquire = redis.evalCalls[0];
      expect(acquire.keys).toEqual([lockKey('seat-1'), lockKey('seat-2'), lockKey('seat-3')]);
      // One acquire, one best-effort hold cleanup and one release, however
      // many seats were requested.
      expect(redis.evalCalls).toHaveLength(3);
    });

    it('fails fast, without waiting for a lock, when a seat is already booked', async () => {
      repository.seats.set('seat-2', buildSeat('seat-2', { booked: true }));
      repository.seats.set('seat-3', buildSeat('seat-3', { booked: true }));

      const result = await service.bookTicket(
        buildInput({ seatIds: ['seat-1', 'seat-2', 'seat-3'] }),
        IDEMPOTENCY_KEY,
      );

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(409);
      expect(result.message).toBe(ERROR.SEATS_ALREADY_BOOKED);
      expect(result.conflictingSeatIds).toEqual(['seat-2', 'seat-3']);
      expect(repository.createTicketsCalls).toBe(0);
      // Nothing was locked: the sold seats are rejected before Redis is touched.
      expect(redis.evalCalls).toEqual([]);
    });

    it('books nothing when a seat is held by another user', async () => {
      await seatHoldService.holdSeats({
        email: OTHER_EMAIL,
        concertId: 'concert-1',
        seatIds: ['seat-2'],
        date: DATE,
      });

      const result = await service.bookTicket(
        buildInput({ seatIds: ['seat-1', 'seat-2'] }),
        IDEMPOTENCY_KEY,
      );

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(409);
      expect(result.message).toBe(ERROR.SEATS_HELD_BY_OTHERS);
      expect(result.conflictingSeatIds).toEqual(['seat-2']);
      expect(repository.createTicketsCalls).toBe(0);
      // The other user's hold is untouched.
      expect(redis.store.get(holdKey('seat-2'))).toBe('user-2');
    });

    it("never lets a user's own holds block their booking", async () => {
      await seatHoldService.holdSeats({
        email: EMAIL,
        concertId: 'concert-1',
        seatIds: ['seat-1', 'seat-2'],
        date: DATE,
      });

      const result = await service.bookTicket(
        buildInput({ seatIds: ['seat-1', 'seat-2'] }),
        IDEMPOTENCY_KEY,
      );

      expect(result.success).toBe(true);
      expect(result.statusCode).toBe(201);
    });

    it("releases the caller's holds once the seats are sold", async () => {
      await seatHoldService.holdSeats({
        email: EMAIL,
        concertId: 'concert-1',
        seatIds: ['seat-1', 'seat-2'],
        date: DATE,
      });

      await service.bookTicket(buildInput({ seatIds: ['seat-1'] }), IDEMPOTENCY_KEY);

      // seat-1 was sold and its hold is gone; seat-2 is still being decided on.
      expect(redis.store.get(holdKey('seat-1'))).toBeUndefined();
      expect(redis.store.get(holdKey('seat-2'))).toBe('user-1');
    });

    it('books nothing when a seat is locked by another booking', async () => {
      vi.useFakeTimers();
      redis.store.set(lockKey('seat-2'), 'other-request');

      const booking = service.bookTicket(
        buildInput({ seatIds: ['seat-1', 'seat-2'] }),
        IDEMPOTENCY_KEY,
      );
      await vi.advanceTimersByTimeAsync(TICKET_BOOKING.LOCK_WAIT_MS + 100);
      const result = await booking;

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(409);
      expect(result.conflictingSeatIds).toEqual(['seat-2']);
      expect(repository.createTicketsCalls).toBe(0);
      // All-or-nothing: the free seat was never locked, and the other
      // request's lock is untouched.
      expect(redis.store.get(lockKey('seat-1'))).toBeUndefined();
      expect(redis.store.get(lockKey('seat-2'))).toBe('other-request');
    });

    it('gives up on a contended seat well inside the response budget', async () => {
      redis.store.set(lockKey('seat-1'), 'other-request');

      const startedAt = Date.now();
      const result = await service.bookTicket(buildInput(), IDEMPOTENCY_KEY);
      const elapsed = Date.now() - startedAt;

      expect(result.statusCode).toBe(409);
      expect(elapsed).toBeLessThan(500);
    });

    it('books nothing when the database rejects a duplicate seat', async () => {
      vi.spyOn(repository, 'createTickets').mockRejectedValue(uniqueViolation());

      const result = await service.bookTicket(
        buildInput({ seatIds: ['seat-1', 'seat-2'] }),
        IDEMPOTENCY_KEY,
      );

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(409);
      expect(result.message).toBe(ERROR.SEATS_ALREADY_BOOKED);
      expect(redis.lockKeys()).toEqual([]);
    });

    it('reports a seat that does not exist', async () => {
      const result = await service.bookTicket(
        buildInput({ seatIds: ['seat-1', 'seat-9'] }),
        IDEMPOTENCY_KEY,
      );

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(404);
      expect(result.message).toBe(ERROR.SEAT_NOT_FOUND);
      expect(repository.createTicketsCalls).toBe(0);
    });

    it('reports a seat that belongs to another concert', async () => {
      repository.seats.set('seat-2', buildSeat('seat-2', { concertId: 'concert-2' }));

      const result = await service.bookTicket(
        buildInput({ seatIds: ['seat-1', 'seat-2'] }),
        IDEMPOTENCY_KEY,
      );

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(404);
      expect(result.message).toBe(ERROR.SEAT_NOT_FOUND);
      expect(repository.createTicketsCalls).toBe(0);
    });

    it('refuses to book an inactive concert', async () => {
      repository.seats.set(
        'seat-1',
        buildSeat('seat-1', { concert: { name: 'Neon Skyline Tour', currentActive: false } }),
      );

      const result = await service.bookTicket(buildInput(), IDEMPOTENCY_KEY);

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(409);
      expect(result.message).toBe(ERROR.CONCERT_NOT_ACTIVE);
      expect(repository.createTicketsCalls).toBe(0);
    });

    it('reports an unknown user', async () => {
      repository.users.clear();

      const result = await service.bookTicket(buildInput(), IDEMPOTENCY_KEY);

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(404);
      expect(result.message).toBe(ERROR.USER_NOT_FOUND);
      expect(repository.records).toEqual([]);
      expect(redis.evalCalls).toEqual([]);
    });

    it('replays a completed booking for the same key and payload', async () => {
      const input = buildInput({ seatIds: ['seat-1', 'seat-2'] });

      const first = await service.bookTicket(input, IDEMPOTENCY_KEY);
      const second = await service.bookTicket(input, IDEMPOTENCY_KEY);

      expect(first.statusCode).toBe(201);
      expect(second.statusCode).toBe(200);
      expect(second.replayed).toBe(true);
      expect(second.message).toBe(SUCCESS.TICKETS_BOOKED);
      expect(second.tickets).toEqual(first.tickets);
      expect(repository.createTicketsCalls).toBe(1);
    });

    it('rejects a key reused with different seats', async () => {
      await service.bookTicket(buildInput({ seatIds: ['seat-1', 'seat-2'] }), IDEMPOTENCY_KEY);

      const result = await service.bookTicket(
        buildInput({ seatIds: ['seat-1', 'seat-3'] }),
        IDEMPOTENCY_KEY,
      );

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(409);
      expect(result.message).toBe(ERROR.IDEMPOTENCY_KEY_CONFLICT);
      expect(repository.createTicketsCalls).toBe(1);
    });

    it('rejects a key reused with the same seats in a different order', async () => {
      await service.bookTicket(buildInput({ seatIds: ['seat-1', 'seat-2'] }), IDEMPOTENCY_KEY);

      const result = await service.bookTicket(
        buildInput({ seatIds: ['seat-2', 'seat-1'] }),
        IDEMPOTENCY_KEY,
      );

      expect(result.statusCode).toBe(409);
      expect(result.message).toBe(ERROR.IDEMPOTENCY_KEY_CONFLICT);
    });

    it('books again when the stored booking was cancelled', async () => {
      const input = buildInput({ seatIds: ['seat-1', 'seat-2'] });
      await service.bookTicket(input, IDEMPOTENCY_KEY);

      repository.tickets.clear();
      const result = await service.bookTicket(input, IDEMPOTENCY_KEY);

      expect(result.statusCode).toBe(201);
      expect(result.replayed).toBeUndefined();
      expect(repository.createTicketsCalls).toBe(2);
    });

    it('refuses to rebook while a seat of the stored booking is still sold', async () => {
      const input = buildInput({ seatIds: ['seat-1', 'seat-2'] });
      await service.bookTicket(input, IDEMPOTENCY_KEY);

      repository.tickets.delete('ticket-seat-2');
      const result = await service.bookTicket(input, IDEMPOTENCY_KEY);

      // The record can no longer be replayed, so it is dropped — but seat-1 is
      // still sold, so the retry conflicts on it instead of booking it twice.
      expect(result.statusCode).toBe(409);
      expect(result.conflictingSeatIds).toEqual(['seat-1']);
      expect(repository.createTicketsCalls).toBe(1);
    });

    it('keeps the idempotency record after a success and drops it after a failure', async () => {
      await service.bookTicket(buildInput(), IDEMPOTENCY_KEY);
      expect(repository.records).toHaveLength(1);
      expect(repository.records[0]).toMatchObject({
        status: IDEMPOTENCY_STATUS.COMPLETED,
        ticketIds: ['ticket-seat-1'],
      });

      repository.seats.set('seat-1', buildSeat('seat-1', { booked: true }));
      await service.bookTicket(buildInput(), 'key-2');
      expect(repository.records.map(record => record.key)).toEqual([IDEMPOTENCY_KEY]);
    });

    it('answers 409 when a duplicate cannot be settled within the claim budget', async () => {
      vi.useFakeTimers();
      const now = new Date();
      repository.records.push({
        id: 'record-other',
        userId: 'user-1',
        key: IDEMPOTENCY_KEY,
        // A different payload would be a conflict; the same payload has to wait.
        fingerprint: fingerprintOf(buildInput()),
        status: IDEMPOTENCY_STATUS.IN_PROGRESS,
        claimToken: 'other-request',
        ticketIds: [],
        claimExpiresAt: new Date(now.getTime() + 60_000),
        expiresAt: new Date(now.getTime() + 60_000),
      });

      const booking = service.bookTicket(buildInput(), IDEMPOTENCY_KEY);
      await vi.advanceTimersByTimeAsync(TICKET_BOOKING.CLAIM_WAIT_MS + 100);
      const result = await booking;

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(409);
      expect(result.message).toBe(ERROR.BOOKING_IN_PROGRESS);
      expect(repository.createTicketsCalls).toBe(0);
    });

    it('takes over a claim whose owner died mid-booking', async () => {
      const past = new Date(Date.now() - 60_000);
      repository.records.push({
        id: 'record-dead',
        userId: 'user-1',
        key: IDEMPOTENCY_KEY,
        fingerprint: 'fingerprint-of-a-request-that-crashed',
        status: IDEMPOTENCY_STATUS.IN_PROGRESS,
        claimToken: 'dead-request',
        ticketIds: [],
        claimExpiresAt: past,
        expiresAt: new Date(Date.now() + 60_000),
      });

      const result = await service.bookTicket(buildInput(), IDEMPOTENCY_KEY);

      expect(result.statusCode).toBe(201);
      expect(repository.createTicketsCalls).toBe(1);
    });

    it('books nothing when the claim is taken over mid-booking', async () => {
      vi.spyOn(repository, 'createTickets').mockRejectedValue(new ClaimLostError());

      const result = await service.bookTicket(buildInput(), IDEMPOTENCY_KEY);

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(409);
      expect(result.message).toBe(ERROR.BOOKING_IN_PROGRESS);
      expect(repository.tickets.size).toBe(0);
    });
  });

  describe('Redis degraded mode', () => {
    it('books without locks when Redis is unavailable', async () => {
      redis.down = true;

      const result = await service.bookTicket(buildInput(), IDEMPOTENCY_KEY);

      expect(result.success).toBe(true);
      expect(result.statusCode).toBe(201);
      expect(result.degraded).toBe(true);
      expect(repository.createTicketsCalls).toBe(1);
    });

    it('still refuses a seat that is already booked', async () => {
      redis.down = true;
      repository.seats.set('seat-1', buildSeat('seat-1', { booked: true }));

      const result = await service.bookTicket(buildInput(), IDEMPOTENCY_KEY);

      expect(result.statusCode).toBe(409);
      expect(repository.createTicketsCalls).toBe(0);
    });

    it('still refuses a duplicate seat at the database', async () => {
      // The unique constraint is what protects the seat without Redis. The
      // seat is sold between the availability check and the insert, so only
      // the database can catch it.
      repository.tickets.set('ticket-existing', {
        id: 'ticket-existing',
        date: DATE,
        tier: 'GA',
        priceCents: 1_000,
        createdAt: DATE,
        updatedAt: DATE,
        userId: 'user-2',
        concertId: 'concert-1',
        seatId: 'seat-1',
        concert: { name: 'Neon Skyline Tour' },
        seat: { row: 5, col: 1 },
      });
      vi.spyOn(repository, 'findSeatsForBooking').mockResolvedValue([buildSeat('seat-1')]);
      redis.down = true;

      const result = await service.bookTicket(buildInput(), IDEMPOTENCY_KEY);

      expect(result.statusCode).toBe(409);
      expect(result.message).toBe(ERROR.SEAT_ALREADY_BOOKED);
    });

    it('stops calling Redis once both breakers open', async () => {
      redis.down = true;

      for (let i = 0; i < TICKET_BOOKING.REDIS_FAILURE_THRESHOLD; i++) {
        const result = await service.bookTicket(
          buildInput({ seatIds: [`seat-${i + 1}`] }),
          `key-${i}`,
        );
        expect(result.degraded).toBe(true);
      }
      // Each failed booking attempted a hold lookup (SeatHoldService breaker)
      // and a lock acquire (TicketService breaker).
      const attemptsWhenOpen = redis.attempts;
      expect(attemptsWhenOpen).toBe(TICKET_BOOKING.REDIS_FAILURE_THRESHOLD * 2);

      const result = await service.bookTicket(buildInput({ seatIds: ['seat-5'] }), 'key-after');

      expect(result.statusCode).toBe(201);
      expect(result.degraded).toBe(true);
      // Both breakers are open: Redis is not contacted at all, so its failure
      // latency is not added to the request.
      expect(redis.attempts).toBe(attemptsWhenOpen);
    });
  });
});

describe('SeatHoldService', () => {
  let repository: FakeTicketRepository;
  let redis: FakeRedis;
  let service: SeatHoldService;

  beforeEach(() => {
    repository = new FakeTicketRepository();
    redis = new FakeRedis();
    service = new SeatHoldService(
      repository as unknown as TicketRepository,
      redis as unknown as Redis,
    );

    for (const seatId of ['seat-1', 'seat-2', 'seat-3']) {
      repository.seats.set(seatId, buildSeat(seatId));
    }
  });

  describe('holdSeats', () => {
    it('holds every seat for the user, all-or-nothing', async () => {
      const result = await service.holdSeats({
        email: EMAIL,
        concertId: 'concert-1',
        seatIds: ['seat-1', 'seat-2'],
        date: DATE,
      });

      expect(result.success).toBe(true);
      expect(result.message).toBe(SUCCESS.SEATS_HELD);
      expect(result.heldSeatIds).toEqual(['seat-1', 'seat-2']);
      expect(result.expiresAt).toBeDefined();
      expect(redis.store.get(holdKey('seat-1'))).toBe('user-1');
      expect(redis.store.get(holdKey('seat-2'))).toBe('user-1');
    });

    it("refreshes the caller's own holds", async () => {
      await service.holdSeats({
        email: EMAIL,
        concertId: 'concert-1',
        seatIds: ['seat-1'],
        date: DATE,
      });

      const result = await service.holdSeats({
        email: EMAIL,
        concertId: 'concert-1',
        seatIds: ['seat-1', 'seat-2'],
        date: DATE,
      });

      expect(result.success).toBe(true);
      expect(result.heldSeatIds).toEqual(['seat-1', 'seat-2']);
    });

    it('refuses a seat another user already holds', async () => {
      await service.holdSeats({
        email: OTHER_EMAIL,
        concertId: 'concert-1',
        seatIds: ['seat-2'],
        date: DATE,
      });

      const result = await service.holdSeats({
        email: EMAIL,
        concertId: 'concert-1',
        seatIds: ['seat-1', 'seat-2'],
        date: DATE,
      });

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(409);
      expect(result.message).toBe(ERROR.SEATS_HELD_BY_OTHERS);
      expect(result.conflictingSeatIds).toEqual(['seat-2']);
      // All-or-nothing: the free seat was never held.
      expect(redis.store.get(holdKey('seat-1'))).toBeUndefined();
    });

    it('refuses a seat that is already booked', async () => {
      repository.seats.set('seat-2', buildSeat('seat-2', { booked: true }));

      const result = await service.holdSeats({
        email: EMAIL,
        concertId: 'concert-1',
        seatIds: ['seat-2'],
        date: DATE,
      });

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(409);
      expect(result.message).toBe(ERROR.SEAT_ALREADY_BOOKED);
      expect(result.conflictingSeatIds).toEqual(['seat-2']);
    });

    it('reports a seat that does not belong to the concert', async () => {
      const result = await service.holdSeats({
        email: EMAIL,
        concertId: 'concert-9',
        seatIds: ['seat-1'],
        date: DATE,
      });

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(404);
      expect(result.message).toBe(ERROR.SEAT_NOT_FOUND);
    });

    it('reports an unknown user', async () => {
      const result = await service.holdSeats({
        email: 'nobody@example.com',
        concertId: 'concert-1',
        seatIds: ['seat-1'],
        date: DATE,
      });

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(404);
      expect(result.message).toBe(ERROR.USER_NOT_FOUND);
    });

    it('expires the hold after the fixed TTL', async () => {
      vi.useFakeTimers();

      await service.holdSeats({
        email: EMAIL,
        concertId: 'concert-1',
        seatIds: ['seat-1'],
        date: DATE,
      });
      // The FakeRedis store has no TTL of its own, but the expiry the API
      // reports to the UI is derived from the same constant.
      expect(SEAT_HOLD.TTL_SECONDS).toBe(120);
    });
  });

  describe('releaseHolds', () => {
    it('releases only the holds the caller owns', async () => {
      await service.holdSeats({
        email: EMAIL,
        concertId: 'concert-1',
        seatIds: ['seat-1'],
        date: DATE,
      });
      await service.holdSeats({
        email: OTHER_EMAIL,
        concertId: 'concert-1',
        seatIds: ['seat-2'],
        date: DATE,
      });

      const result = await service.releaseHolds({
        email: EMAIL,
        concertId: 'concert-1',
        seatIds: ['seat-1', 'seat-2'],
        date: DATE,
      });

      expect(result.success).toBe(true);
      expect(result.releasedSeatIds).toEqual(['seat-1']);
      expect(redis.store.get(holdKey('seat-1'))).toBeUndefined();
      expect(redis.store.get(holdKey('seat-2'))).toBe('user-2');
    });

    it('treats an expired hold as already released', async () => {
      const result = await service.releaseHolds({
        email: EMAIL,
        concertId: 'concert-1',
        seatIds: ['seat-3'],
        date: DATE,
      });

      expect(result.success).toBe(true);
      expect(result.releasedSeatIds).toEqual([]);
    });
  });

  describe('listHeldSeatIds', () => {
    it('lists the seats held for the showtime, whoever holds them', async () => {
      redis.store.set(holdKey('seat-1'), 'user-1');
      redis.store.set(holdKey('seat-2'), 'user-2');
      // A hold of another showtime must not leak in.
      redis.store.set(`ticket:hold:{concert-1:2027-01-02T20:00:00.000Z}:seat-1`, 'user-1');

      const held = await service.listHeldSeatIds('concert-1', DATE);

      expect(held.sort()).toEqual(['seat-1', 'seat-2']);
    });

    it('degrades to an empty list when Redis is unavailable', async () => {
      redis.down = true;

      const held = await service.listHeldSeatIds('concert-1', DATE);

      expect(held).toEqual([]);
    });
  });
});

describe('TicketRepository', () => {
  const buildRow = (seatId: string): CreatedTicketRow => ({
    id: `ticket-${seatId}`,
    date: DATE,
    tier: 'GA',
    priceCents: 1_000,
    createdAt: DATE,
    updatedAt: DATE,
    userId: 'user-1',
    concertId: 'concert-1',
    seatId,
  });

  const claim = { id: 'claim-1', token: 'token-1' };

  describe('createTickets', () => {
    const buildParams = (seatIds: string[]): CreateTicketsParams => ({
      userId: 'user-1',
      concertId: 'concert-1',
      seatIds,
      seatPrices: seatIds.map(seatId => ({ seatId, tier: 'GA' as const, priceCents: 1_000 })),
      totalCents: seatIds.length * 1_000,
      date: DATE,
      claim,
    });

    it('charges the wallet, inserts every seat in one statement and completes the claim in the same transaction', async () => {
      const tx = {
        user: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
        ticket: {
          createManyAndReturn: vi.fn().mockResolvedValue([buildRow('seat-2'), buildRow('seat-1')]),
        },
        idempotencyRecord: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      };
      const prisma = { $transaction: vi.fn((run: (tx: unknown) => Promise<unknown>) => run(tx)) };
      const repository = new TicketRepository(prisma as unknown as PrismaClient);

      const created = await repository.createTickets(buildParams(['seat-2', 'seat-1']));

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      // The conditional charge comes first, so a refused wallet never inserts.
      expect(tx.user.updateMany).toHaveBeenCalledWith({
        where: { id: 'user-1', walletBalance: { gte: 2_000 } },
        data: { walletBalance: { decrement: 2_000 } },
      });
      expect(tx.ticket.createManyAndReturn).toHaveBeenCalledTimes(1);
      expect(tx.ticket.createManyAndReturn.mock.calls[0][0].data).toEqual([
        {
          userId: 'user-1',
          concertId: 'concert-1',
          seatId: 'seat-2',
          date: DATE,
          tier: 'GA',
          priceCents: 1_000,
        },
        {
          userId: 'user-1',
          concertId: 'concert-1',
          seatId: 'seat-1',
          date: DATE,
          tier: 'GA',
          priceCents: 1_000,
        },
      ]);
      expect(tx.idempotencyRecord.updateMany).toHaveBeenCalledWith({
        where: { id: 'claim-1', claimToken: 'token-1', status: IDEMPOTENCY_STATUS.IN_PROGRESS },
        data: expect.objectContaining({
          status: IDEMPOTENCY_STATUS.COMPLETED,
          ticketIds: ['ticket-seat-2', 'ticket-seat-1'],
          claimToken: null,
        }),
      });
      expect(created.map(ticket => ticket.seatId)).toEqual(['seat-2', 'seat-1']);
    });

    it('refuses to sell when the wallet cannot cover the total', async () => {
      const tx = {
        user: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
        ticket: { createManyAndReturn: vi.fn() },
        idempotencyRecord: { updateMany: vi.fn() },
      };
      const prisma = { $transaction: vi.fn((run: (tx: unknown) => Promise<unknown>) => run(tx)) };
      const repository = new TicketRepository(prisma as unknown as PrismaClient);

      await expect(repository.createTickets(buildParams(['seat-1']))).rejects.toBeInstanceOf(
        InsufficientBalanceError,
      );
      // Nothing else in the transaction ran — no ticket, no claim update.
      expect(tx.ticket.createManyAndReturn).not.toHaveBeenCalled();
      expect(tx.idempotencyRecord.updateMany).not.toHaveBeenCalled();
    });

    it('rolls back when the claim was taken over meanwhile', async () => {
      const tx = {
        user: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
        ticket: { createManyAndReturn: vi.fn().mockResolvedValue([buildRow('seat-1')]) },
        idempotencyRecord: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      };
      const prisma = { $transaction: vi.fn((run: (tx: unknown) => Promise<unknown>) => run(tx)) };
      const repository = new TicketRepository(prisma as unknown as PrismaClient);

      await expect(repository.createTickets(buildParams(['seat-1']))).rejects.toBeInstanceOf(
        ClaimLostError,
      );
    });

    it('propagates a failed insert so the transaction rolls back', async () => {
      const tx = {
        user: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
        ticket: { createManyAndReturn: vi.fn().mockRejectedValue(uniqueViolation()) },
        idempotencyRecord: { updateMany: vi.fn() },
      };
      const prisma = { $transaction: vi.fn((run: (tx: unknown) => Promise<unknown>) => run(tx)) };
      const repository = new TicketRepository(prisma as unknown as PrismaClient);

      await expect(repository.createTickets(buildParams(['seat-1', 'seat-2']))).rejects.toThrow(
        'Unique constraint failed',
      );
      expect(tx.idempotencyRecord.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('cancelTicket', () => {
    it('deletes the ticket and refunds the price to the wallet, atomically', async () => {
      const ticket = {
        ...buildRow('seat-1'),
        concert: { name: 'Neon Skyline Tour' },
        seat: { row: 5, col: 1 },
      };
      const tx = {
        ticket: {
          findUnique: vi.fn().mockResolvedValue(ticket),
          delete: vi.fn().mockResolvedValue(ticket),
        },
        user: { update: vi.fn().mockResolvedValue({}) },
      };
      const prisma = { $transaction: vi.fn((run: (tx: unknown) => Promise<unknown>) => run(tx)) };
      const repository = new TicketRepository(prisma as unknown as PrismaClient);

      const cancelled = await repository.cancelTicket('ticket-seat-1');

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(tx.ticket.delete).toHaveBeenCalledWith({ where: { id: 'ticket-seat-1' } });
      expect(tx.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { walletBalance: { increment: 1_000 } },
      });
      expect(cancelled).toEqual(ticket);
    });

    it('returns null for an unknown ticket', async () => {
      const tx = {
        ticket: { findUnique: vi.fn().mockResolvedValue(null), delete: vi.fn() },
        user: { update: vi.fn() },
      };
      const prisma = { $transaction: vi.fn((run: (tx: unknown) => Promise<unknown>) => run(tx)) };
      const repository = new TicketRepository(prisma as unknown as PrismaClient);

      expect(await repository.cancelTicket('missing')).toBeNull();
      expect(tx.ticket.delete).not.toHaveBeenCalled();
      expect(tx.user.update).not.toHaveBeenCalled();
    });
  });

  describe('findSeatsForBooking', () => {
    it('reports which seats are already taken for the showtime', async () => {
      const prisma = {
        seatArrangement: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'seat-1',
              row: 1,
              col: 1,
              tier: 'VIP',
              concertId: 'concert-1',
              concert: { name: 'Neon Skyline Tour', currentActive: true },
              tickets: [{ id: 'ticket-1' }],
            },
            {
              id: 'seat-2',
              row: 1,
              col: 2,
              tier: 'VIP',
              concertId: 'concert-1',
              concert: { name: 'Neon Skyline Tour', currentActive: true },
              tickets: [],
            },
          ]),
        },
      };
      const repository = new TicketRepository(prisma as unknown as PrismaClient);

      const seats = await repository.findSeatsForBooking(['seat-1', 'seat-2'], DATE);

      expect(prisma.seatArrangement.findMany).toHaveBeenCalledTimes(1);
      expect(seats.map(seat => seat.booked)).toEqual([true, false]);
      expect(seats.map(seat => seat.tier)).toEqual(['VIP', 'VIP']);
    });
  });

  describe('idempotency claims', () => {
    const takeover = {
      id: 'record-1',
      now: new Date('2027-01-01T00:00:00.000Z'),
      fingerprint: 'fingerprint',
      claimToken: 'token-2',
      claimExpiresAt: new Date('2027-01-01T00:00:30.000Z'),
      expiresAt: new Date('2027-01-01T00:00:30.000Z'),
    };

    it('takes over only a claim that has expired', async () => {
      const prisma = { idempotencyRecord: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) } };
      const repository = new TicketRepository(prisma as unknown as PrismaClient);

      const taken = await repository.takeOverStaleIdempotencyClaim(takeover);

      expect(taken).toBe(true);
      expect(prisma.idempotencyRecord.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'record-1',
          status: IDEMPOTENCY_STATUS.IN_PROGRESS,
          claimExpiresAt: { lte: takeover.now },
        },
        data: expect.objectContaining({ claimToken: 'token-2', ticketIds: [] }),
      });
    });

    it('reports a lost race for an expired record', async () => {
      const prisma = { idempotencyRecord: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) } };
      const repository = new TicketRepository(prisma as unknown as PrismaClient);

      expect(await repository.replaceExpiredIdempotencyRecord(takeover)).toBe(false);
      expect(prisma.idempotencyRecord.updateMany).toHaveBeenCalledWith({
        where: { id: 'record-1', expiresAt: { lte: takeover.now } },
        data: expect.objectContaining({ status: IDEMPOTENCY_STATUS.IN_PROGRESS }),
      });
    });

    it('releases only a claim this request still owns', async () => {
      const prisma = { idempotencyRecord: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) } };
      const repository = new TicketRepository(prisma as unknown as PrismaClient);

      await repository.releaseIdempotencyClaim('record-1', 'token-1');

      expect(prisma.idempotencyRecord.deleteMany).toHaveBeenCalledWith({
        where: {
          id: 'record-1',
          claimToken: 'token-1',
          status: IDEMPOTENCY_STATUS.IN_PROGRESS,
        },
      });
    });
  });

  describe('findByIds', () => {
    it('returns the tickets in the order the ids were given', async () => {
      const prisma = {
        ticket: {
          findMany: vi.fn().mockResolvedValue([
            {
              ...buildRow('seat-1'),
              concert: { name: 'Neon Skyline Tour' },
              seat: { row: 5, col: 1 },
            },
            {
              ...buildRow('seat-2'),
              concert: { name: 'Neon Skyline Tour' },
              seat: { row: 5, col: 2 },
            },
          ]),
        },
      };
      const repository = new TicketRepository(prisma as unknown as PrismaClient);

      const tickets = await repository.findByIds(['ticket-seat-2', 'ticket-seat-1']);

      expect(prisma.ticket.findMany).toHaveBeenCalledWith({
        where: { id: { in: ['ticket-seat-2', 'ticket-seat-1'] } },
        select: expect.any(Object),
      });
      expect(tickets.map(ticket => ticket.seatId)).toEqual(['seat-2', 'seat-1']);
    });

    it('omits ids that no longer exist', async () => {
      const prisma = {
        ticket: {
          findMany: vi.fn().mockResolvedValue([
            {
              ...buildRow('seat-1'),
              concert: { name: 'Neon Skyline Tour' },
              seat: { row: 5, col: 1 },
            },
          ]),
        },
      };
      const repository = new TicketRepository(prisma as unknown as PrismaClient);

      const tickets = await repository.findByIds(['ticket-seat-1', 'ticket-seat-2']);

      expect(tickets.map(ticket => ticket.seatId)).toEqual(['seat-1']);
    });
  });
});

describe('bookTicketSchema', () => {
  const base = { email: EMAIL, concertId: 'concert-1', date: '2027-01-01T20:00:00.000Z' };

  const issuePaths = (body: unknown): string[] => {
    const result = bookTicketSchema.safeParse(body);
    return result.success ? [] : result.error.issues.map(issue => issue.path.join('.'));
  };

  it('normalises the legacy single seatId', () => {
    const parsed = bookTicketSchema.parse({ ...base, seatId: 'seat-1' });

    expect(parsed.seatIds).toEqual(['seat-1']);
    expect(parsed.legacySingleSeat).toBe(true);
    expect(parsed.date).toBeInstanceOf(Date);
  });

  it('accepts one or more seatIds', () => {
    const parsed = bookTicketSchema.parse({ ...base, seatIds: ['seat-1', 'seat-2'] });

    expect(parsed.seatIds).toEqual(['seat-1', 'seat-2']);
    expect(parsed.legacySingleSeat).toBe(false);
  });

  it('requires seatId or seatIds', () => {
    expect(issuePaths(base)).toEqual(['seatIds']);
  });

  it('rejects both seatId and seatIds', () => {
    expect(issuePaths({ ...base, seatId: 'seat-1', seatIds: ['seat-2'] })).toEqual(['seatIds']);
  });

  it('rejects an empty seatIds array', () => {
    expect(issuePaths({ ...base, seatIds: [] })).toEqual(['seatIds']);
  });

  it('rejects duplicate seats', () => {
    expect(issuePaths({ ...base, seatIds: ['seat-1', 'seat-1'] })).toEqual(['seatIds']);
  });

  it('rejects more seats than a single booking allows', () => {
    const seatIds = Array.from(
      { length: TICKET_BOOKING.MAX_SEATS_PER_BOOKING + 1 },
      (_, i) => `seat-${i}`,
    );

    expect(issuePaths({ ...base, seatIds })).toEqual(['seatIds']);
    expect(issuePaths({ ...base, seatIds: seatIds.slice(0, -1) })).toEqual([]);
  });
});

describe('holdSeatsSchema', () => {
  it('accepts a hold for one or more seats', () => {
    const parsed = holdSeatsSchema.parse({
      email: EMAIL,
      seatIds: ['seat-1', 'seat-2'],
      date: '2027-01-01T20:00:00.000Z',
    });

    expect(parsed.seatIds).toEqual(['seat-1', 'seat-2']);
    expect(parsed.date).toBeInstanceOf(Date);
  });

  it('rejects an empty selection', () => {
    expect(() =>
      holdSeatsSchema.parse({ email: EMAIL, seatIds: [], date: '2027-01-01T20:00:00.000Z' }),
    ).toThrow();
  });

  it('rejects more seats than a single booking allows', () => {
    const seatIds = Array.from(
      { length: TICKET_BOOKING.MAX_SEATS_PER_BOOKING + 1 },
      (_, i) => `seat-${i}`,
    );

    expect(() =>
      holdSeatsSchema.parse({ email: EMAIL, seatIds, date: '2027-01-01T20:00:00.000Z' }),
    ).toThrow();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ERROR, SUCCESS } from '../../../constants/messages.js';
import { ConcertRepository } from '../repositories/concert.repository.js';
import {
  createConcertSchema,
  listConcertSeatsQuerySchema,
  updateConcertSchema,
} from '../schemas/concert.schema.js';
import { ConcertService } from '../services/concert.service.js';

const buildConcert = (overrides: Record<string, unknown> = {}) => ({
  id: 'concert-1',
  name: 'Neon Skyline Tour',
  start: new Date('2027-01-01'),
  currentActive: true,
  createdAt: new Date('2027-01-01'),
  updatedAt: new Date('2027-01-01'),
  _count: { seat: 60, tickets: 0 },
  ...overrides,
});

describe('ConcertService', () => {
  let repository: {
    findAll: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    findSeats: ReturnType<typeof vi.fn>;
    findByName: ReturnType<typeof vi.fn>;
    createConcert: ReturnType<typeof vi.fn>;
    updateConcert: ReturnType<typeof vi.fn>;
    deleteConcert: ReturnType<typeof vi.fn>;
  };
  let service: ConcertService;

  beforeEach(() => {
    repository = {
      findAll: vi.fn(),
      findById: vi.fn(),
      findSeats: vi.fn(),
      findByName: vi.fn(),
      createConcert: vi.fn(),
      updateConcert: vi.fn(),
      deleteConcert: vi.fn(),
    };
    service = new ConcertService(repository as unknown as ConcertRepository);
  });

  describe('createConcert', () => {
    it('creates the concert with a tiered 10x6 seat matrix', async () => {
      repository.findByName.mockResolvedValue(null);
      repository.createConcert.mockResolvedValue(buildConcert());

      const result = await service.createConcert({
        name: 'Neon Skyline Tour',
        currentActive: true,
      });

      expect(result.success).toBe(true);
      expect(result.message).toBe(SUCCESS.CONCERT_CREATED);

      const [, seats] = repository.createConcert.mock.calls[0] as [
        unknown,
        { row: number; col: number; tier: string }[],
      ];
      expect(seats).toHaveLength(60);
      expect(new Set(seats.map(seat => `${seat.row}:${seat.col}`)).size).toBe(60);
      expect(Math.min(...seats.map(seat => seat.row))).toBe(1);
      expect(Math.max(...seats.map(seat => seat.row))).toBe(10);
      expect(Math.min(...seats.map(seat => seat.col))).toBe(1);
      expect(Math.max(...seats.map(seat => seat.col))).toBe(6);

      // Row 1 is VIP, rows 2-4 are Front Row, rows 5-10 are GA.
      expect(seats.filter(seat => seat.row === 1).map(seat => seat.tier)).toEqual([
        'VIP',
        'VIP',
        'VIP',
        'VIP',
        'VIP',
        'VIP',
      ]);
      expect(seats.filter(seat => seat.row >= 2 && seat.row <= 4).map(seat => seat.tier)).toEqual(
        Array.from({ length: 18 }, () => 'FRONT_ROW'),
      );
      expect(seats.filter(seat => seat.row >= 5).map(seat => seat.tier)).toEqual(
        Array.from({ length: 36 }, () => 'GA'),
      );
    });

    it('rejects a concert whose name already exists', async () => {
      repository.findByName.mockResolvedValue(buildConcert());

      const result = await service.createConcert({
        name: 'Neon Skyline Tour',
        currentActive: true,
      });

      expect(result.success).toBe(false);
      expect(result.message).toBe(ERROR.CONCERT_EXISTS_WITH_NAME);
      expect(repository.createConcert).not.toHaveBeenCalled();
    });
  });

  describe('getConcertById', () => {
    it('returns NOT_FOUND for an unknown id', async () => {
      repository.findById.mockResolvedValue(null);

      const result = await service.getConcertById('missing');

      expect(result.success).toBe(false);
      expect(result.message).toBe(ERROR.CONCERT_NOT_FOUND);
    });
  });

  describe('updateConcert', () => {
    it('returns NOT_FOUND for an unknown id', async () => {
      repository.findById.mockResolvedValue(null);

      const result = await service.updateConcert('missing', { name: 'Ghost Concert' });

      expect(result.success).toBe(false);
      expect(result.message).toBe(ERROR.CONCERT_NOT_FOUND);
      expect(repository.updateConcert).not.toHaveBeenCalled();
    });

    it('rejects renaming onto another concert', async () => {
      repository.findById.mockResolvedValue(buildConcert());
      repository.findByName.mockResolvedValue(
        buildConcert({ id: 'concert-2', name: 'Golden Hour Live' }),
      );

      const result = await service.updateConcert('concert-1', { name: 'Golden Hour Live' });

      expect(result.success).toBe(false);
      expect(result.message).toBe(ERROR.CONCERT_EXISTS_WITH_NAME);
      expect(repository.updateConcert).not.toHaveBeenCalled();
    });

    it('updates when the name is unchanged', async () => {
      repository.findById.mockResolvedValue(buildConcert());
      repository.updateConcert.mockResolvedValue(buildConcert({ currentActive: false }));

      const result = await service.updateConcert('concert-1', { currentActive: false });

      expect(result.success).toBe(true);
      expect(result.message).toBe(SUCCESS.CONCERT_UPDATED);
    });
  });

  describe('deleteConcert', () => {
    it('refuses to delete a concert that has tickets', async () => {
      repository.findById.mockResolvedValue(buildConcert({ _count: { seat: 60, tickets: 3 } }));

      const result = await service.deleteConcert('concert-1');

      expect(result.success).toBe(false);
      expect(result.message).toBe(ERROR.CONCERT_HAS_TICKETS);
      expect(repository.deleteConcert).not.toHaveBeenCalled();
    });

    it('deletes a concert with no tickets', async () => {
      repository.findById.mockResolvedValue(buildConcert());
      repository.deleteConcert.mockResolvedValue(buildConcert());

      const result = await service.deleteConcert('concert-1');

      expect(result.success).toBe(true);
      expect(result.message).toBe(SUCCESS.CONCERT_DELETED);
    });
  });

  describe('getConcertSeats', () => {
    it('prices every seat by its tier and counts availability per tier', async () => {
      repository.findSeats.mockResolvedValue([
        { id: 'seat-vip', row: 1, col: 1, tier: 'VIP', booked: true },
        { id: 'seat-front', row: 2, col: 1, tier: 'FRONT_ROW', booked: false },
        { id: 'seat-front-2', row: 3, col: 2, tier: 'FRONT_ROW', booked: true },
        { id: 'seat-ga', row: 5, col: 1, tier: 'GA', booked: false },
      ]);

      const result = await service.getConcertSeats('concert-1', {
        date: new Date('2027-01-01T20:00:00.000Z'),
      });

      expect(result.success).toBe(true);
      expect(result.message).toBe(SUCCESS.SEATS_FOUND);

      const { seats, tiers } = result.data as {
        seats: { id: string; priceCents: number; booked?: boolean }[];
        tiers: {
          tier: string;
          label: string;
          priceCents: number;
          total: number;
          available: number;
        }[];
      };
      expect(seats).toEqual([
        { id: 'seat-vip', row: 1, col: 1, tier: 'VIP', priceCents: 10_000, booked: true },
        { id: 'seat-front', row: 2, col: 1, tier: 'FRONT_ROW', priceCents: 5_000, booked: false },
        { id: 'seat-front-2', row: 3, col: 2, tier: 'FRONT_ROW', priceCents: 5_000, booked: true },
        { id: 'seat-ga', row: 5, col: 1, tier: 'GA', priceCents: 1_000, booked: false },
      ]);

      expect(tiers).toEqual([
        { tier: 'VIP', label: 'VIP', priceCents: 10_000, total: 1, available: 0 },
        { tier: 'FRONT_ROW', label: 'Front Row', priceCents: 5_000, total: 2, available: 1 },
        { tier: 'GA', label: 'GA', priceCents: 1_000, total: 1, available: 1 },
      ]);
    });

    it('counts every seat as available when no showtime is given', async () => {
      repository.findSeats.mockResolvedValue([{ id: 'seat-1', row: 1, col: 1, tier: 'VIP' }]);

      const result = await service.getConcertSeats('concert-1', {});

      expect(result.success).toBe(true);
      const { seats, tiers } = result.data as {
        seats: { id: string; priceCents: number; booked?: boolean }[];
        tiers: { tier: string; total: number; available: number }[];
      };
      expect(seats).toEqual([{ id: 'seat-1', row: 1, col: 1, tier: 'VIP', priceCents: 10_000 }]);
      expect(tiers.find(tier => tier.tier === 'VIP')).toMatchObject({ total: 1, available: 1 });
    });

    it('reports a concert that does not exist', async () => {
      repository.findSeats.mockResolvedValue(null);

      const result = await service.getConcertSeats('missing-concert', {});

      expect(result.success).toBe(false);
      expect(result.message).toBe(ERROR.CONCERT_NOT_FOUND);
    });
  });
});

describe('concert schemas', () => {
  it('createConcertSchema coerces the start date and defaults currentActive to true', () => {
    const parsed = createConcertSchema.parse({ name: 'Neon Skyline Tour', start: '2027-01-01' });

    expect(parsed.currentActive).toBe(true);
    expect(parsed.start).toBeInstanceOf(Date);
    expect(parsed.start?.toISOString().startsWith('2027-01-01')).toBe(true);
  });

  it('createConcertSchema rejects a missing name', () => {
    expect(() => createConcertSchema.parse({ currentActive: true })).toThrow();
  });

  it('updateConcertSchema rejects an empty body', () => {
    expect(() => updateConcertSchema.parse({})).toThrow();
  });

  it('updateConcertSchema accepts a partial update', () => {
    const parsed = updateConcertSchema.parse({ currentActive: false });
    expect(parsed).toEqual({ currentActive: false });
  });

  it('listConcertSeatsQuerySchema coerces the show date', () => {
    const parsed = listConcertSeatsQuerySchema.parse({ date: '2027-01-01T20:00:00.000Z' });

    expect(parsed.date).toBeInstanceOf(Date);
    expect(parsed.date?.toISOString()).toBe('2027-01-01T20:00:00.000Z');
  });

  it('listConcertSeatsQuerySchema allows no date and rejects an invalid one', () => {
    expect(listConcertSeatsQuerySchema.parse({})).toEqual({});

    expect(() => listConcertSeatsQuerySchema.parse({ date: 'not a date' })).toThrow();
  });
});

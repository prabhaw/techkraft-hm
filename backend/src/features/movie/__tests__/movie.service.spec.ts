import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ERROR, SUCCESS } from '../../../constants/messages.js';
import { MovieRepository } from '../repositories/movie.repository.js';
import {
  createMovieSchema,
  listMovieSeatsQuerySchema,
  updateMovieSchema,
} from '../schemas/movie.schema.js';
import { MovieService } from '../services/movie.service.js';

const buildMovie = (overrides: Record<string, unknown> = {}) => ({
  id: 'movie-1',
  name: 'Man',
  start: new Date('2026-01-01'),
  currentActive: true,
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
  _count: { seat: 60, tickets: 0 },
  ...overrides,
});

describe('MovieService', () => {
  let repository: {
    findAll: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    findSeats: ReturnType<typeof vi.fn>;
    findByName: ReturnType<typeof vi.fn>;
    createMovie: ReturnType<typeof vi.fn>;
    updateMovie: ReturnType<typeof vi.fn>;
    deleteMovie: ReturnType<typeof vi.fn>;
  };
  let service: MovieService;

  beforeEach(() => {
    repository = {
      findAll: vi.fn(),
      findById: vi.fn(),
      findSeats: vi.fn(),
      findByName: vi.fn(),
      createMovie: vi.fn(),
      updateMovie: vi.fn(),
      deleteMovie: vi.fn(),
    };
    service = new MovieService(repository as unknown as MovieRepository);
  });

  describe('createMovie', () => {
    it('creates the movie with a generated 10x6 seat matrix', async () => {
      repository.findByName.mockResolvedValue(null);
      repository.createMovie.mockResolvedValue(buildMovie());

      const result = await service.createMovie({ name: 'Man', currentActive: true });

      expect(result.success).toBe(true);
      expect(result.message).toBe(SUCCESS.MOVIE_CREATED);

      const [, seats] = repository.createMovie.mock.calls[0] as [
        unknown,
        { row: number; col: number }[],
      ];
      expect(seats).toHaveLength(60);
      expect(new Set(seats.map(seat => `${seat.row}:${seat.col}`)).size).toBe(60);
      expect(Math.min(...seats.map(seat => seat.row))).toBe(1);
      expect(Math.max(...seats.map(seat => seat.row))).toBe(10);
      expect(Math.min(...seats.map(seat => seat.col))).toBe(1);
      expect(Math.max(...seats.map(seat => seat.col))).toBe(6);
    });

    it('rejects a movie whose name already exists', async () => {
      repository.findByName.mockResolvedValue(buildMovie());

      const result = await service.createMovie({ name: 'Man', currentActive: true });

      expect(result.success).toBe(false);
      expect(result.message).toBe(ERROR.MOVIE_EXISTS_WITH_NAME);
      expect(repository.createMovie).not.toHaveBeenCalled();
    });
  });

  describe('getMovieById', () => {
    it('returns NOT_FOUND for an unknown id', async () => {
      repository.findById.mockResolvedValue(null);

      const result = await service.getMovieById('missing');

      expect(result.success).toBe(false);
      expect(result.message).toBe(ERROR.MOVIE_NOT_FOUND);
    });
  });

  describe('updateMovie', () => {
    it('returns NOT_FOUND for an unknown id', async () => {
      repository.findById.mockResolvedValue(null);

      const result = await service.updateMovie('missing', { name: 'Ghost Movie' });

      expect(result.success).toBe(false);
      expect(result.message).toBe(ERROR.MOVIE_NOT_FOUND);
      expect(repository.updateMovie).not.toHaveBeenCalled();
    });

    it('rejects renaming onto another movie', async () => {
      repository.findById.mockResolvedValue(buildMovie());
      repository.findByName.mockResolvedValue(buildMovie({ id: 'movie-2', name: 'Logic On' }));

      const result = await service.updateMovie('movie-1', { name: 'Logic On' });

      expect(result.success).toBe(false);
      expect(result.message).toBe(ERROR.MOVIE_EXISTS_WITH_NAME);
      expect(repository.updateMovie).not.toHaveBeenCalled();
    });

    it('updates when the name is unchanged', async () => {
      repository.findById.mockResolvedValue(buildMovie());
      repository.updateMovie.mockResolvedValue(buildMovie({ currentActive: false }));

      const result = await service.updateMovie('movie-1', { currentActive: false });

      expect(result.success).toBe(true);
      expect(result.message).toBe(SUCCESS.MOVIE_UPDATED);
    });
  });

  describe('deleteMovie', () => {
    it('refuses to delete a movie that has tickets', async () => {
      repository.findById.mockResolvedValue(buildMovie({ _count: { seat: 60, tickets: 3 } }));

      const result = await service.deleteMovie('movie-1');

      expect(result.success).toBe(false);
      expect(result.message).toBe(ERROR.MOVIE_HAS_TICKETS);
      expect(repository.deleteMovie).not.toHaveBeenCalled();
    });

    it('deletes a movie with no tickets', async () => {
      repository.findById.mockResolvedValue(buildMovie());
      repository.deleteMovie.mockResolvedValue(buildMovie());

      const result = await service.deleteMovie('movie-1');

      expect(result.success).toBe(true);
      expect(result.message).toBe(SUCCESS.MOVIE_DELETED);
    });
  });

  describe('getMovieSeats', () => {
    it('lists the seats with their booking status for a showtime', async () => {
      repository.findSeats.mockResolvedValue([
        { id: 'seat-1', row: 1, col: 1, booked: true },
        { id: 'seat-2', row: 1, col: 2, booked: false },
      ]);

      const result = await service.getMovieSeats('movie-1', {
        date: new Date('2026-01-01T18:00:00.000Z'),
      });

      expect(result.success).toBe(true);
      expect(result.message).toBe(SUCCESS.SEATS_FOUND);
      expect(result.data).toEqual([
        { id: 'seat-1', row: 1, col: 1, booked: true },
        { id: 'seat-2', row: 1, col: 2, booked: false },
      ]);
      expect(repository.findSeats).toHaveBeenCalledWith(
        'movie-1',
        new Date('2026-01-01T18:00:00.000Z'),
      );
    });

    it('lists the seats without a booking status when no showtime is given', async () => {
      repository.findSeats.mockResolvedValue([{ id: 'seat-1', row: 1, col: 1 }]);

      const result = await service.getMovieSeats('movie-1', {});

      expect(result.success).toBe(true);
      expect(result.data).toEqual([{ id: 'seat-1', row: 1, col: 1 }]);
      expect(repository.findSeats).toHaveBeenCalledWith('movie-1', undefined);
    });

    it('reports a movie that does not exist', async () => {
      repository.findSeats.mockResolvedValue(null);

      const result = await service.getMovieSeats('missing-movie', {});

      expect(result.success).toBe(false);
      expect(result.message).toBe(ERROR.MOVIE_NOT_FOUND);
    });
  });
});

describe('movie schemas', () => {
  it('createMovieSchema coerces the start date and defaults currentActive to true', () => {
    const parsed = createMovieSchema.parse({ name: 'Man', start: '2026-01-01' });

    expect(parsed.currentActive).toBe(true);
    expect(parsed.start).toBeInstanceOf(Date);
    expect(parsed.start?.toISOString().startsWith('2026-01-01')).toBe(true);
  });

  it('createMovieSchema rejects a missing name', () => {
    expect(() => createMovieSchema.parse({ currentActive: true })).toThrow();
  });

  it('updateMovieSchema rejects an empty body', () => {
    expect(() => updateMovieSchema.parse({})).toThrow();
  });

  it('updateMovieSchema accepts a partial update', () => {
    const parsed = updateMovieSchema.parse({ currentActive: false });
    expect(parsed).toEqual({ currentActive: false });
  });

  it('listMovieSeatsQuerySchema coerces the showtime date', () => {
    const parsed = listMovieSeatsQuerySchema.parse({ date: '2026-01-01T18:00:00.000Z' });

    expect(parsed.date).toBeInstanceOf(Date);
    expect(parsed.date?.toISOString()).toBe('2026-01-01T18:00:00.000Z');
  });

  it('listMovieSeatsQuerySchema allows no date and rejects an invalid one', () => {
    expect(listMovieSeatsQuerySchema.parse({})).toEqual({});

    expect(() => listMovieSeatsQuerySchema.parse({ date: 'not a date' })).toThrow();
  });
});

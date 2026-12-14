import { Prisma, PrismaClient } from '../../../generated/prisma/client.js';
import {
  CreateMovieInputTypes,
  MovieListQueryTypes,
  SeatInputTypes,
  SeatTypes,
  UpdateMovieInputTypes,
} from '../types/movie.types.js';

// Fields returned for every movie query, including seat/ticket counts so the
// client can show occupancy without a second request.
const movieSelect = {
  id: true,
  name: true,
  start: true,
  currentActive: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { seat: true, tickets: true } },
} satisfies Prisma.MovieSelect;

export class MovieRepository {
  private prisma: PrismaClient;

  constructor(prismaClient: PrismaClient) {
    this.prisma = prismaClient;
  }

  async findAll(query: MovieListQueryTypes) {
    const where: Prisma.MovieWhereInput = {};

    if (query.currentActive !== undefined) {
      where.currentActive = query.currentActive;
    }
    if (query.search) {
      where.name = { contains: query.search, mode: 'insensitive' };
    }

    return this.prisma.movie.findMany({
      where,
      select: movieSelect,
      orderBy: { createdAt: 'desc' },
    });
  }

  async findById(movieId: string) {
    return this.prisma.movie.findUnique({
      where: { id: movieId },
      select: movieSelect,
    });
  }

  /**
   * A movie's seats in row/column order, or null when the movie does not
   * exist. With `date`, each seat also reports whether it is already booked
   * for that showtime.
   */
  async findSeats(movieId: string, date?: Date): Promise<SeatTypes[] | null> {
    return date ? this.findSeatsForShowtime(movieId, date) : this.findAllSeats(movieId);
  }

  private async findAllSeats(movieId: string): Promise<SeatTypes[] | null> {
    const movie = await this.prisma.movie.findUnique({
      where: { id: movieId },
      select: {
        seat: {
          orderBy: [{ row: 'asc' }, { col: 'asc' }],
          select: { id: true, row: true, col: true },
        },
      },
    });

    return movie?.seat.map(({ id, row, col }) => ({ id, row, col })) ?? null;
  }

  private async findSeatsForShowtime(movieId: string, date: Date): Promise<SeatTypes[] | null> {
    const movie = await this.prisma.movie.findUnique({
      where: { id: movieId },
      select: {
        seat: {
          orderBy: [{ row: 'asc' }, { col: 'asc' }],
          select: {
            id: true,
            row: true,
            col: true,
            tickets: { where: { date }, select: { id: true } },
          },
        },
      },
    });

    return (
      movie?.seat.map(({ id, row, col, tickets }) => ({
        id,
        row,
        col,
        booked: tickets.length > 0,
      })) ?? null
    );
  }

  async findByName(name: string) {
    return this.prisma.movie.findUnique({
      where: { name },
      select: movieSelect,
    });
  }

  async createMovie(data: CreateMovieInputTypes, seats: SeatInputTypes[]) {
    return this.prisma.movie.create({
      data: {
        name: data.name,
        start: data.start,
        currentActive: data.currentActive,
        // Generate the seat matrix with the movie in a single write.
        seat: { create: seats },
      },
      select: movieSelect,
    });
  }

  async updateMovie(movieId: string, data: UpdateMovieInputTypes) {
    return this.prisma.movie.update({
      where: { id: movieId },
      data,
      select: movieSelect,
    });
  }

  async deleteMovie(movieId: string) {
    return this.prisma.movie.delete({
      where: { id: movieId },
      select: movieSelect,
    });
  }
}

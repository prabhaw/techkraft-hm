import { Prisma, PrismaClient } from '../../../generated/prisma/client.js';
import {
  ConcertListQueryTypes,
  ConcertSeatsQueryTypes,
  CreateConcertInputTypes,
  SeatInputTypes,
  SeatRowTypes,
  UpdateConcertInputTypes,
} from '../types/concert.types.js';

// Fields returned for every concert query, including seat/ticket counts so the
// client can show occupancy without a second request.
const concertSelect = {
  id: true,
  name: true,
  start: true,
  currentActive: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { seat: true, tickets: true } },
} satisfies Prisma.ConcertSelect;

export class ConcertRepository {
  private prisma: PrismaClient;

  constructor(prismaClient: PrismaClient) {
    this.prisma = prismaClient;
  }

  async findAll(query: ConcertListQueryTypes) {
    const where: Prisma.ConcertWhereInput = {};

    if (query.currentActive !== undefined) {
      where.currentActive = query.currentActive;
    }
    if (query.search) {
      where.name = { contains: query.search, mode: 'insensitive' };
    }

    return this.prisma.concert.findMany({
      where,
      select: concertSelect,
      orderBy: { createdAt: 'desc' },
    });
  }

  async findById(concertId: string) {
    return this.prisma.concert.findUnique({
      where: { id: concertId },
      select: concertSelect,
    });
  }

  /**
   * A concert's seats in row/column order, or null when the concert does not
   * exist. With `date`, each seat also reports whether it is already booked
   * for that show.
   */
  async findSeats(concertId: string, date?: Date): Promise<SeatRowTypes[] | null> {
    return date ? this.findSeatsForShowtime(concertId, date) : this.findAllSeats(concertId);
  }

  private async findAllSeats(concertId: string): Promise<SeatRowTypes[] | null> {
    const concert = await this.prisma.concert.findUnique({
      where: { id: concertId },
      select: {
        seat: {
          orderBy: [{ row: 'asc' }, { col: 'asc' }],
          select: { id: true, row: true, col: true, tier: true },
        },
      },
    });

    return concert?.seat.map(({ id, row, col, tier }) => ({ id, row, col, tier })) ?? null;
  }

  private async findSeatsForShowtime(
    concertId: string,
    date: Date,
  ): Promise<SeatRowTypes[] | null> {
    const concert = await this.prisma.concert.findUnique({
      where: { id: concertId },
      select: {
        seat: {
          orderBy: [{ row: 'asc' }, { col: 'asc' }],
          select: {
            id: true,
            row: true,
            col: true,
            tier: true,
            tickets: { where: { date }, select: { id: true } },
          },
        },
      },
    });

    return (
      concert?.seat.map(({ id, row, col, tier, tickets }) => ({
        id,
        row,
        col,
        tier,
        booked: tickets.length > 0,
      })) ?? null
    );
  }

  async findByName(name: string) {
    return this.prisma.concert.findUnique({
      where: { name },
      select: concertSelect,
    });
  }

  async createConcert(data: CreateConcertInputTypes, seats: SeatInputTypes[]) {
    return this.prisma.concert.create({
      data: {
        name: data.name,
        start: data.start,
        currentActive: data.currentActive,
        // Generate the seat matrix with the concert in a single write.
        seat: { create: seats },
      },
      select: concertSelect,
    });
  }

  async updateConcert(concertId: string, data: UpdateConcertInputTypes) {
    return this.prisma.concert.update({
      where: { id: concertId },
      data,
      select: concertSelect,
    });
  }

  async deleteConcert(concertId: string) {
    return this.prisma.concert.delete({
      where: { id: concertId },
      select: concertSelect,
    });
  }
}

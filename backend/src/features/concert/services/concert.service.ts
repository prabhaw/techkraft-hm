import { unifiedResponse } from 'uni-response';

import {
  SEAT_MATRIX,
  TICKET_TIERS,
  type TicketTierName,
  tierForRow,
} from '../../../constants/config.constants.js';
import { ERROR, SUCCESS } from '../../../constants/messages.js';
import { ConcertRepository } from '../repositories/concert.repository.js';
import {
  ConcertListQueryTypes,
  ConcertSeatsQueryTypes,
  ConcertSeatsTypes,
  CreateConcertInputTypes,
  SeatInputTypes,
  SeatRowTypes,
  SeatTypes,
  TierAvailabilityTypes,
  UpdateConcertInputTypes,
} from '../types/concert.types.js';

export class ConcertService {
  constructor(private readonly concertRepository: ConcertRepository) {}

  /**
   * Build the full seat matrix (ROWS x COLS) for a concert, each seat carrying
   * the price tier of its row. Rows and columns are 1-based.
   */
  private generateSeatMatrix(): SeatInputTypes[] {
    const seats: SeatInputTypes[] = [];
    for (let row = 1; row <= SEAT_MATRIX.ROWS; row++) {
      for (let col = 1; col <= SEAT_MATRIX.COLS; col++) {
        seats.push({ row, col, tier: tierForRow(row) });
      }
    }
    return seats;
  }

  async getAllConcerts(query: ConcertListQueryTypes) {
    const concerts = await this.concertRepository.findAll(query);
    return unifiedResponse(true, SUCCESS.CONCERTS_FOUND, concerts);
  }

  async getConcertById(concertId: string) {
    const concert = await this.concertRepository.findById(concertId);

    if (!concert) {
      return unifiedResponse(false, ERROR.CONCERT_NOT_FOUND);
    }

    return unifiedResponse(true, SUCCESS.CONCERT_FOUND, concert);
  }

  /**
   * The concert's seat catalogue: every seat with its tier and price, plus
   * availability counts per tier for the requested show.
   */
  async getConcertSeats(concertId: string, query: ConcertSeatsQueryTypes) {
    const seatRows = await this.concertRepository.findSeats(concertId, query.date);

    if (!seatRows) {
      return unifiedResponse(false, ERROR.CONCERT_NOT_FOUND);
    }

    // Each seat carries the price of its tier, so the UI can show the
    // catalogue (VIP $100 / Front Row $50 / GA $10) and a running total.
    const seats: SeatTypes[] = seatRows.map(({ tier, ...seat }) => ({
      ...seat,
      tier,
      priceCents: TICKET_TIERS[tier as TicketTierName].priceCents,
    }));

    const tiers = this.buildTierAvailability(seatRows);
    return unifiedResponse(true, SUCCESS.SEATS_FOUND, { seats, tiers });
  }

  /** Per-tier totals and, when a showtime was requested, free-seat counts. */
  private buildTierAvailability(seats: SeatRowTypes[]): TierAvailabilityTypes[] {
    const byTier = new Map<TicketTierName, { total: number; available: number }>(
      (Object.keys(TICKET_TIERS) as TicketTierName[]).map(tier => [
        tier,
        // Without a showtime every seat counts as free — `booked` is unknown.
        { total: 0, available: 0 },
      ]),
    );

    for (const seat of seats) {
      const tier = byTier.get(seat.tier as TicketTierName);
      if (!tier) {
        continue;
      }
      tier.total += 1;
      if (seat.booked !== true) {
        tier.available += 1;
      }
    }

    return (Object.keys(TICKET_TIERS) as TicketTierName[]).map(tier => ({
      tier,
      label: TICKET_TIERS[tier].label,
      priceCents: TICKET_TIERS[tier].priceCents,
      total: byTier.get(tier)!.total,
      available: byTier.get(tier)!.available,
    }));
  }

  async createConcert(createConcertInputObj: CreateConcertInputTypes) {
    const existingConcert = await this.concertRepository.findByName(createConcertInputObj.name);
    if (existingConcert) {
      return unifiedResponse(false, ERROR.CONCERT_EXISTS_WITH_NAME);
    }

    const newConcert = await this.concertRepository.createConcert(
      createConcertInputObj,
      this.generateSeatMatrix(),
    );
    return unifiedResponse(true, SUCCESS.CONCERT_CREATED, newConcert);
  }

  async updateConcert(concertId: string, updateConcertInputObj: UpdateConcertInputTypes) {
    const existingConcert = await this.concertRepository.findById(concertId);
    if (!existingConcert) {
      return unifiedResponse(false, ERROR.CONCERT_NOT_FOUND);
    }

    // Renaming onto another concert's name would violate the unique constraint.
    if (updateConcertInputObj.name && updateConcertInputObj.name !== existingConcert.name) {
      const concertWithName = await this.concertRepository.findByName(updateConcertInputObj.name);
      if (concertWithName) {
        return unifiedResponse(false, ERROR.CONCERT_EXISTS_WITH_NAME);
      }
    }

    const updatedConcert = await this.concertRepository.updateConcert(
      concertId,
      updateConcertInputObj,
    );
    return unifiedResponse(true, SUCCESS.CONCERT_UPDATED, updatedConcert);
  }

  async deleteConcert(concertId: string) {
    const existingConcert = await this.concertRepository.findById(concertId);
    if (!existingConcert) {
      return unifiedResponse(false, ERROR.CONCERT_NOT_FOUND);
    }

    // Tickets reference the concert with ON DELETE RESTRICT, so a concert with
    // bookings cannot be removed — fail with a clear message instead.
    if (existingConcert._count.tickets > 0) {
      return unifiedResponse(false, ERROR.CONCERT_HAS_TICKETS);
    }

    const deletedConcert = await this.concertRepository.deleteConcert(concertId);
    return unifiedResponse(true, SUCCESS.CONCERT_DELETED, deletedConcert);
  }
}

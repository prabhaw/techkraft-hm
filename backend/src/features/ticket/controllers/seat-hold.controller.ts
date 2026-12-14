import { NextFunction, Request, Response } from 'express';
import { unifiedResponse } from 'uni-response';

import { ERROR } from '../../../constants/messages.js';
import { SeatHoldService } from '../services/seat-hold.service.js';
import { HoldSeatsInputTypes } from '../types/ticket.types.js';

/**
 * Map a failed hold result to the right HTTP status:
 *   404 — user does not exist, or a seat does not belong to the concert
 *   409 — a seat is booked, the concert is inactive, or another user holds it
 *   400 — anything else
 */
const failureStatus = (message: string): number => {
  if (message === ERROR.USER_NOT_FOUND || message === ERROR.SEAT_NOT_FOUND) {
    return 404;
  }
  if (
    message === ERROR.SEAT_ALREADY_BOOKED ||
    message === ERROR.SEATS_ALREADY_BOOKED ||
    message === ERROR.SEATS_HELD_BY_OTHERS ||
    message === ERROR.CONCERT_NOT_ACTIVE
  ) {
    return 409;
  }
  return 400;
};

export class SeatHoldController {
  constructor(private readonly seatHoldService: SeatHoldService) {}

  /**
   * POST /v1/concerts/:id/seats/hold
   * Holds the seats in the body for the user identified by `email`, for a
   * fixed 2-minute TTL. Other users see held seats as unavailable; re-holding
   * seats the caller already holds refreshes their expiry.
   *
   * Body: { email, seatIds, date }
   *
   * @returns 200 with `{ heldSeatIds, expiresAt }`, 404 unknown user/seat,
   *          409 a seat is booked or held by another user.
   */
  holdSeats = async (
    req: Request<{ id: string }, {}, Omit<HoldSeatsInputTypes, 'concertId'>>,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const input: HoldSeatsInputTypes = { ...req.body, concertId: req.params.id };
      const result = await this.seatHoldService.holdSeats(input);

      if (result.degraded) {
        req.log.warn('Seat holds requested while Redis is unavailable (degraded mode)');
        res.setHeader('X-Hold-Degraded', 'true');
      }

      const data = result.heldSeatIds
        ? { heldSeatIds: result.heldSeatIds, expiresAt: result.expiresAt }
        : null;
      const error = result.conflictingSeatIds
        ? { conflictingSeatIds: result.conflictingSeatIds }
        : null;

      res
        .status(result.statusCode)
        .json(unifiedResponse(result.success, result.message, data, error));
    } catch (error) {
      next(error);
    }
  };

  /**
   * DELETE /v1/concerts/:id/seats/hold
   * Releases this user's holds on the given seats — the checkout was abandoned
   * or the selection changed. Expired holds are fine: the seats are already
   * free, and the missing ones are simply not in `releasedSeatIds`.
   *
   * Body: { email, seatIds, date }
   *
   * @returns 200 with `{ releasedSeatIds }`, 404 unknown user.
   */
  releaseHolds = async (
    req: Request<{ id: string }, {}, Omit<HoldSeatsInputTypes, 'concertId'>>,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const input: HoldSeatsInputTypes = { ...req.body, concertId: req.params.id };
      const result = await this.seatHoldService.releaseHolds(input);

      const data = result.releasedSeatIds ? { releasedSeatIds: result.releasedSeatIds } : null;
      res.status(result.statusCode).json(unifiedResponse(result.success, result.message, data));
    } catch (error) {
      next(error);
    }
  };
}

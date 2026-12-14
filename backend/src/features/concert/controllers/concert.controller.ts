import { NextFunction, Request, Response } from 'express';
import { unifiedResponse } from 'uni-response';

import { ERROR } from '../../../constants/messages.js';
import { SeatHoldService } from '../../ticket/services/seat-hold.service.js';
import { listConcertSeatsQuerySchema } from '../schemas/concert.schema.js';
import { ConcertService } from '../services/concert.service.js';
import {
  ConcertListQueryTypes,
  ConcertSeatsTypes,
  CreateConcertInputTypes,
  UpdateConcertInputTypes,
} from '../types/concert.types.js';

/**
 * Map a failed service result to the right HTTP status:
 *   404 — concert does not exist
 *   409 — conflict (duplicate name, or the concert already has tickets)
 *   400 — anything else
 */
const failureStatus = (message: string): number => {
  if (message === ERROR.CONCERT_NOT_FOUND) {
    return 404;
  }
  if (message === ERROR.CONCERT_EXISTS_WITH_NAME || message === ERROR.CONCERT_HAS_TICKETS) {
    return 409;
  }
  return 400;
};

export class ConcertController {
  constructor(
    private readonly concertService: ConcertService,
    // Fills the seat map's held-seat state; the seats endpoint is its only
    // read-side consumer.
    private readonly seatHoldService: SeatHoldService,
  ) {}

  /**
   * GET /v1/concerts?search=<name>&currentActive=<true|false>
   * Lists concerts, newest first. Both query params are optional.
   */
  getAllConcerts = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query: ConcertListQueryTypes = {
        currentActive:
          req.query.currentActive === 'true'
            ? true
            : req.query.currentActive === 'false'
              ? false
              : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      };
      const result = await this.concertService.getAllConcerts(query);
      res.status(result.success ? 200 : failureStatus(result.message)).json(result);
    } catch (error) {
      next(error);
    }
  };

  /**
   * GET /v1/concerts/:id
   * Returns a single concert, or 404 if it does not exist.
   */
  getConcertById = async (
    req: Request<{ id: string }>,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await this.concertService.getConcertById(req.params.id);
      res.status(result.success ? 200 : failureStatus(result.message)).json(result);
    } catch (error) {
      next(error);
    }
  };

  /**
   * GET /v1/concerts/:id/seats?date=<show date>
   * The concert's ticket catalogue: every seat with its tier and price, plus
   * availability counts per tier. With `date`, each seat also reports whether
   * it is already booked for that show, and the seats other users are holding
   * right now (2-minute checkout holds) are listed.
   */
  getConcertSeats = async (
    req: Request<{ id: string }>,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const parsedQuery = listConcertSeatsQuerySchema.safeParse(req.query);

      if (!parsedQuery.success) {
        const errorMessages = parsedQuery.error.issues.map(issue => ({
          path: issue.path.join('.'),
          message: issue.message,
        }));
        res.status(400).json(unifiedResponse(false, 'Validation error', null, errorMessages));
        return;
      }

      const result = await this.concertService.getConcertSeats(req.params.id, parsedQuery.data);

      if (result.success && result.data && parsedQuery.data.date) {
        // Seats held by other users are unavailable for the show; the hold
        // service degrades to an empty list when Redis is unreachable.
        const seats = result.data as ConcertSeatsTypes;
        seats.heldSeatIds = await this.seatHoldService.listHeldSeatIds(
          req.params.id,
          parsedQuery.data.date,
        );
      }

      res.status(result.success ? 200 : failureStatus(result.message)).json(result);
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /v1/concerts
   * Creates a concert together with its 10x6 seat matrix.
   *
   * @returns 201 on success, 409 if a concert with the same name exists.
   */
  createConcert = async (
    req: Request<{}, {}, CreateConcertInputTypes>,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await this.concertService.createConcert(req.body);
      res.status(result.success ? 201 : failureStatus(result.message)).json(result);
    } catch (error) {
      next(error);
    }
  };

  /**
   * PATCH /v1/concerts/:id
   * Partially updates a concert (name, start, currentActive).
   *
   * @returns 200 on success, 404 if not found, 409 on a duplicate name.
   */
  updateConcert = async (
    req: Request<{ id: string }, {}, UpdateConcertInputTypes>,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await this.concertService.updateConcert(req.params.id, req.body);
      res.status(result.success ? 200 : failureStatus(result.message)).json(result);
    } catch (error) {
      next(error);
    }
  };

  /**
   * DELETE /v1/concerts/:id
   * Deletes a concert. A concert with tickets cannot be deleted (409).
   */
  deleteConcert = async (
    req: Request<{ id: string }>,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await this.concertService.deleteConcert(req.params.id);
      res.status(result.success ? 200 : failureStatus(result.message)).json(result);
    } catch (error) {
      next(error);
    }
  };
}

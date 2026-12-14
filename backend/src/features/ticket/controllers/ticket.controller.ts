import { NextFunction, Request, Response } from 'express';
import { unifiedResponse } from 'uni-response';

import { ERROR } from '../../../constants/messages.js';
import { TicketService } from '../services/ticket.service.js';
import { BookTicketInputTypes } from '../types/ticket.types.js';

/**
 * Map a failed service result to the right HTTP status:
 *   404 — ticket or user does not exist
 *   403 — ticket belongs to another user
 *   402 — the wallet cannot cover the booking
 *   400 — anything else
 */
const failureStatus = (message: string): number => {
  if (message === ERROR.TICKET_NOT_FOUND || message === ERROR.USER_NOT_FOUND) {
    return 404;
  }
  if (message === ERROR.TICKET_ACCESS_FORBIDDEN) {
    return 403;
  }
  if (message === ERROR.INSUFFICIENT_BALANCE) {
    return 402;
  }
  return 400;
};

export class TicketController {
  private ticketService: TicketService;

  constructor(ticketService: TicketService) {
    this.ticketService = ticketService;
  }

  /**
   * POST /v1/tickets
   * Books one or more seats for the user identified by `email` in the body,
   * charging the total price to their prepaid wallet.
   *
   * Requires an `Idempotency-Key: <key>` header. Retrying with the same key
   * and the same body returns the original tickets (200, with
   * `X-Idempotent-Replay: true`) instead of creating duplicates; reusing the
   * key with a different body is a 409.
   *
   * `data` holds an array of tickets when the request used `seatIds`, and a
   * single ticket when it used the legacy `seatId`.
   *
   * @returns 201 on a new booking, 200 on an idempotent replay,
   *          404 unknown user/seat, 402 insufficient balance,
   *          409 seat taken / held / key conflict.
   */
  bookTicket = async (
    req: Request<{}, {}, BookTicketInputTypes>,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const idempotencyKey = req.headers['idempotency-key'];
      if (typeof idempotencyKey !== 'string' || idempotencyKey.trim() === '') {
        res.status(400).json(unifiedResponse(false, ERROR.IDEMPOTENCY_KEY_REQUIRED));
        return;
      }

      const result = await this.ticketService.bookTicket(req.body, idempotencyKey);

      if (result.replayed) {
        res.setHeader('X-Idempotent-Replay', 'true');
      }

      // Redis was unavailable, so the booking ran without seat locks and the
      // database constraint alone guaranteed correctness. Surfaced here so the
      // degraded mode is visible in logs and to the caller.
      if (result.degraded) {
        req.log.warn('Booking completed without Redis seat locks (degraded mode)');
        res.setHeader('X-Booking-Degraded', 'true');
      }

      const tickets = result.tickets ?? null;
      const data = tickets && req.body.legacySingleSeat ? tickets[0] : tickets;
      const error =
        result.balanceError ??
        (result.conflictingSeatIds ? { conflictingSeatIds: result.conflictingSeatIds } : null);

      res
        .status(result.statusCode)
        .json(unifiedResponse(result.success, result.message, data, error));
    } catch (error) {
      next(error);
    }
  };

  /**
   * GET /v1/tickets/mine?email=<email>
   * Lists the tickets of the user with the given email, in showtime order.
   */
  getMyTickets = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const email = req.query.email as string; // Validated by `validateQuery(emailQuerySchema)`
      const result = await this.ticketService.getMyTickets(email);
      res.status(result.success ? 200 : failureStatus(result.message)).json(result);
    } catch (error) {
      next(error);
    }
  };

  /**
   * GET /v1/tickets/:id?email=<email>
   * Returns a ticket (403 if it belongs to a different user than `email`).
   */
  getTicketById = async (
    req: Request<{ id: string }>,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const email = req.query.email as string; // Validated by `validateQuery(emailQuerySchema)`
      const result = await this.ticketService.getTicketById(email, req.params.id);
      res.status(result.success ? 200 : failureStatus(result.message)).json(result);
    } catch (error) {
      next(error);
    }
  };

  /**
   * DELETE /v1/tickets/:id?email=<email>
   * Cancels a ticket, freeing the seat for that showtime and refunding the
   * price to the owner's wallet (403 if it belongs to a different user than
   * `email`).
   */
  cancelTicket = async (
    req: Request<{ id: string }>,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const email = req.query.email as string; // Validated by `validateQuery(emailQuerySchema)`
      const result = await this.ticketService.cancelTicket(email, req.params.id);
      res.status(result.success ? 200 : failureStatus(result.message)).json(result);
    } catch (error) {
      next(error);
    }
  };
}

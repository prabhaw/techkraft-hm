import { Router } from 'express';

import { PrismaService } from '../../../config/prisma.config.js';
import { RedisService } from '../../../config/redis.config.js';
import { validateQuery, validateRequest } from '../../../middleware/validation.middleware.js';
import { TicketController } from '../controllers/ticket.controller.js';
import { TicketRepository } from '../repositories/ticket.repository.js';
import { bookTicketSchema, emailQuerySchema } from '../schemas/ticket.schema.js';
import { TicketService } from '../services/ticket.service.js';

/**
 * Ticket routes
 *
 * Mounted in src/router.ts under `/tickets`, so the full paths are:
 *   POST   /v1/tickets                     book seats (email in body + Idempotency-Key)
 *   GET    /v1/tickets/mine?email=...      the user's tickets
 *   GET    /v1/tickets/:id?email=...       one ticket
 *   DELETE /v1/tickets/:id?email=...       cancel a ticket
 *
 * There is no authentication — the user is identified by email.
 */

const prismaService = PrismaService.getInstance();
const prisma = prismaService.client; // Get the PrismaClient instance
const redisService = RedisService.getInstance();
const redis = redisService.client; // Get the shared Redis client
const ticketRepository = new TicketRepository(prisma);
const ticketService = new TicketService(ticketRepository, redis);
const ticketController = new TicketController(ticketService);

const router = Router();

/**
 * POST /v1/tickets
 * Books one or more seats for the user identified by `email` in the body,
 * all-or-nothing: if any seat is unavailable, none is booked.
 *
 * Body: { email, movieId, seatIds, date } or { email, movieId, seatId, date }
 * Header: `Idempotency-Key: <key>` is required — retrying with the same key
 * and body returns the original tickets instead of double-booking.
 *
 * @returns 201 new booking, 200 idempotent replay, 404 unknown user/seat,
 *          409 seat taken / key conflict.
 */
router.post('/', validateRequest(bookTicketSchema), ticketController.bookTicket);

/**
 * GET /v1/tickets/mine?email=<email>
 * Lists the tickets of the user with the given email. Registered before
 * `/:id` so the literal segment is not captured as a ticket id.
 */
router.get('/mine', validateQuery(emailQuerySchema), ticketController.getMyTickets);

/**
 * GET /v1/tickets/:id?email=<email>
 * Returns a ticket.
 *
 * @returns 200, 404 if not found, 403 if it belongs to another user.
 */
router.get('/:id', validateQuery(emailQuerySchema), ticketController.getTicketById);

/**
 * DELETE /v1/tickets/:id?email=<email>
 * Cancels a ticket, freeing the seat for that showtime.
 *
 * @returns 200 on success, 404 if not found, 403 if it belongs to another user.
 */
router.delete('/:id', validateQuery(emailQuerySchema), ticketController.cancelTicket);

export default router;

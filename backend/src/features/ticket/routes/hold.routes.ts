import { Router } from 'express';

import { PrismaService } from '../../../config/prisma.config.js';
import { RedisService } from '../../../config/redis.config.js';
import { validateRequest } from '../../../middleware/validation.middleware.js';
import { SeatHoldController } from '../controllers/seat-hold.controller.js';
import { TicketRepository } from '../repositories/ticket.repository.js';
import { holdSeatsSchema } from '../schemas/ticket.schema.js';
import { SeatHoldService } from '../services/seat-hold.service.js';

/**
 * Seat-hold routes
 *
 * Mounted by the concert router under `/:id/seats/hold`, so the full paths are:
 *   POST   /v1/concerts/:id/seats/hold   hold seats for 2 minutes
 *   DELETE /v1/concerts/:id/seats/hold   release this user's holds
 *
 * The user is identified by the `email` in the body (there is no
 * authentication), and the concert comes from the path parameter.
 */

// Dependency Injection — wired by hand, bottom up:
// PrismaService (singleton) -> Repository -> Service -> Controller.
const prismaService = PrismaService.getInstance();
const prisma = prismaService.client; // Get the PrismaClient instance
const redisService = RedisService.getInstance();
const redis = redisService.client; // Get the shared Redis client
const ticketRepository = new TicketRepository(prisma);
const seatHoldService = new SeatHoldService(ticketRepository, redis);
const seatHoldController = new SeatHoldController(seatHoldService);

// mergeParams: the router is mounted under the concert router's `/:id/...`
// path, and the hold endpoints need that concert id.
const router = Router({ mergeParams: true });

/**
 * POST /v1/concerts/:id/seats/hold
 * Holds every seat in the body for the user, all-or-nothing, for a fixed
 * 2-minute TTL. Seats already held by this user are refreshed.
 *
 * Body: { email, seatIds, date } — the same selection the booking will send.
 *
 * @returns 200 with the held seats and the expiry, 404 unknown user/seat,
 *          409 a seat is booked or held by another user.
 */
router.post('/', validateRequest(holdSeatsSchema), seatHoldController.holdSeats);

/**
 * DELETE /v1/concerts/:id/seats/hold
 * Releases this user's holds on the given seats.
 *
 * Body: { email, seatIds, date }
 *
 * @returns 200 with the seats that were actually still held.
 */
router.delete('/', validateRequest(holdSeatsSchema), seatHoldController.releaseHolds);

export default router;

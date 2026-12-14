import { Router } from 'express';

import { PrismaService } from '../../../config/prisma.config.js';
import { RedisService } from '../../../config/redis.config.js';
import { validateRequest } from '../../../middleware/validation.middleware.js';
import { TicketRepository } from '../../ticket/repositories/ticket.repository.js';
import holdRoutes from '../../ticket/routes/hold.routes.js';
import { SeatHoldService } from '../../ticket/services/seat-hold.service.js';
import { ConcertController } from '../controllers/concert.controller.js';
import { ConcertRepository } from '../repositories/concert.repository.js';
import { createConcertSchema, updateConcertSchema } from '../schemas/concert.schema.js';
import { ConcertService } from '../services/concert.service.js';

/**
 * Concert routes
 *
 * Mounted in src/router.ts under `/concerts`, so the full paths are:
 *   GET    /v1/concerts
 *   GET    /v1/concerts/:id/seats
 *   POST   /v1/concerts/:id/seats/hold    2-minute checkout holds (ticket feature)
 *   DELETE /v1/concerts/:id/seats/hold
 *   GET    /v1/concerts/:id
 *   POST   /v1/concerts
 *   PATCH  /v1/concerts/:id
 *   DELETE /v1/concerts/:id
 *
 * All routes are public (there is no authentication). Bodies are validated
 * with Zod before the controller — and therefore the database — is reached.
 *
 * Creating a concert also generates its 10x6 seat matrix (see ConcertService).
 */

// Dependency Injection — wired by hand, bottom up:
// PrismaService (singleton) -> Repository -> Service -> Controller.
const prismaService = PrismaService.getInstance();
const prisma = prismaService.client; // Get the PrismaClient instance
const redisService = RedisService.getInstance();
const redis = redisService.client; // Get the shared Redis client
const concertRepository = new ConcertRepository(prisma);
const concertService = new ConcertService(concertRepository);
// The seat map needs the active checkout holds, owned by the ticket feature.
const ticketRepository = new TicketRepository(prisma);
const seatHoldService = new SeatHoldService(ticketRepository, redis);
const concertController = new ConcertController(concertService, seatHoldService);

const router = Router();

/**
 * GET /v1/concerts
 * Lists concerts, newest first.
 *
 * Optional query params:
 *   ?search=<text>            case-insensitive match on the concert name
 *   ?currentActive=true|false only active / inactive concerts
 */
router.get('/', concertController.getAllConcerts);

/**
 * POST + DELETE /v1/concerts/:id/seats/hold
 * Seat holds for the booking UI — mounted before the seat routes so the
 * longer literal path is matched first.
 */
router.use('/:id/seats/hold', holdRoutes);

/**
 * GET /v1/concerts/:id/seats?date=<show date>
 * The concert's seats in row/column order, or 404 if the concert is not
 * found. With `date`, each seat also says whether it is already booked for
 * that show, per-tier availability is included, and the seats other users
 * are holding right now are listed.
 */
router.get('/:id/seats', concertController.getConcertSeats);

/**
 * GET /v1/concerts/:id
 * Returns a single concert (with seat/ticket counts), or 404.
 */
router.get('/:id', concertController.getConcertById);

/**
 * POST /v1/concerts
 * Creates a concert together with its 10x6 seat matrix.
 *
 * Body: { name, start?, currentActive? } — `name` must be unique.
 *
 * @returns 201 on success, 409 on duplicate name.
 */
router.post('/', validateRequest(createConcertSchema), concertController.createConcert);

/**
 * PATCH /v1/concerts/:id
 * Partially updates a concert — at least one field must be provided.
 *
 * @returns 200 on success, 404 if not found, 409 on a duplicate name.
 */
router.patch('/:id', validateRequest(updateConcertSchema), concertController.updateConcert);

/**
 * DELETE /v1/concerts/:id
 * Deletes a concert. A concert that already has tickets cannot be deleted.
 *
 * @returns 200 on success, 404 if not found, 409 if it has tickets.
 */
router.delete('/:id', concertController.deleteConcert);

export default router;

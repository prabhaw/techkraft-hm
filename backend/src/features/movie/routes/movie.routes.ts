import { Router } from 'express';

import { PrismaService } from '../../../config/prisma.config.js';
import { validateRequest } from '../../../middleware/validation.middleware.js';
import { MovieController } from '../controllers/movie.controller.js';
import { MovieRepository } from '../repositories/movie.repository.js';
import { createMovieSchema, updateMovieSchema } from '../schemas/movie.schema.js';
import { MovieService } from '../services/movie.service.js';

/**
 * Movie routes
 *
 * Mounted in src/router.ts under `/movies`, so the full paths are:
 *   GET    /v1/movies
 *   GET    /v1/movies/:id/seats
 *   GET    /v1/movies/:id
 *   POST   /v1/movies
 *   PATCH  /v1/movies/:id
 *   DELETE /v1/movies/:id
 *
 * All routes are public (there is no authentication). Bodies are validated
 * with Zod before the controller — and therefore the database — is reached.
 *
 * Creating a movie also generates its 10x6 seat matrix (see MovieService).
 */

// Dependency Injection — wired by hand, bottom up:
// PrismaService (singleton) -> Repository -> Service -> Controller.
const prismaService = PrismaService.getInstance();
const prisma = prismaService.client; // Get the PrismaClient instance
const movieRepository = new MovieRepository(prisma);
const movieService = new MovieService(movieRepository);
const movieController = new MovieController(movieService);

const router = Router();

/**
 * GET /v1/movies
 * Lists movies, newest first.
 *
 * Optional query params:
 *   ?search=<text>            case-insensitive match on the movie name
 *   ?currentActive=true|false only active / inactive movies
 */
router.get('/', movieController.getAllMovies);

/**
 * GET /v1/movies/:id/seats?date=<showtime>
 * Lists the movie's seats in row/column order, or 404 if the movie is not found.
 * With `date`, each seat also says whether it is already booked for that showtime.
 */
router.get('/:id/seats', movieController.getMovieSeats);

/**
 * GET /v1/movies/:id
 * Returns a single movie (with seat/ticket counts), or 404 if not found.
 */
router.get('/:id', movieController.getMovieById);

/**
 * POST /v1/movies
 * Creates a movie together with its 10x6 seat matrix.
 *
 * Body: { name, start?, currentActive? } — `name` must be unique.
 *
 * @returns 201 on success, 409 on duplicate name.
 */
router.post('/', validateRequest(createMovieSchema), movieController.createMovie);

/**
 * PATCH /v1/movies/:id
 * Partially updates a movie — at least one field must be provided.
 *
 * @returns 200 on success, 404 if not found, 409 on a duplicate name.
 */
router.patch('/:id', validateRequest(updateMovieSchema), movieController.updateMovie);

/**
 * DELETE /v1/movies/:id
 * Deletes a movie. A movie that already has tickets cannot be deleted.
 *
 * @returns 200 on success, 404 if not found, 409 if it has tickets.
 */
router.delete('/:id', movieController.deleteMovie);

export default router;

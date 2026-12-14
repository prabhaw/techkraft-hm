import { NextFunction, Request, Response } from 'express';
import { unifiedResponse } from 'uni-response';

import { ERROR } from '../../../constants/messages.js';
import { listMovieSeatsQuerySchema } from '../schemas/movie.schema.js';
import { MovieService } from '../services/movie.service.js';
import {
  CreateMovieInputTypes,
  MovieListQueryTypes,
  UpdateMovieInputTypes,
} from '../types/movie.types.js';

/**
 * Map a failed service result to the right HTTP status:
 *   404 — movie does not exist
 *   409 — conflict (duplicate name, or the movie already has tickets)
 *   400 — anything else
 */
const failureStatus = (message: string): number => {
  if (message === ERROR.MOVIE_NOT_FOUND) {
    return 404;
  }
  if (message === ERROR.MOVIE_EXISTS_WITH_NAME || message === ERROR.MOVIE_HAS_TICKETS) {
    return 409;
  }
  return 400;
};

export class MovieController {
  private movieService: MovieService;

  constructor(movieService: MovieService) {
    this.movieService = movieService;
  }

  /**
   * GET /v1/movies?search=<name>&currentActive=<true|false>
   * Lists movies, newest first. Both query params are optional.
   */
  getAllMovies = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query: MovieListQueryTypes = {
        currentActive:
          req.query.currentActive === 'true'
            ? true
            : req.query.currentActive === 'false'
              ? false
              : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      };
      const result = await this.movieService.getAllMovies(query);
      res.status(result.success ? 200 : failureStatus(result.message)).json(result);
    } catch (error) {
      next(error);
    }
  };

  /**
   * GET /v1/movies/:id
   * Returns a single movie, or 404 if it does not exist.
   */
  getMovieById = async (
    req: Request<{ id: string }>,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await this.movieService.getMovieById(req.params.id);
      res.status(result.success ? 200 : failureStatus(result.message)).json(result);
    } catch (error) {
      next(error);
    }
  };

  /**
   * GET /v1/movies/:id/seats?date=<showtime>
   * Lists the movie's seats. With `date`, each seat also reports whether it
   * is already booked for that showtime.
   */
  getMovieSeats = async (
    req: Request<{ id: string }>,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const parsedQuery = listMovieSeatsQuerySchema.safeParse(req.query);

      if (!parsedQuery.success) {
        const errorMessages = parsedQuery.error.issues.map(issue => ({
          path: issue.path.join('.'),
          message: issue.message,
        }));
        res.status(400).json(unifiedResponse(false, 'Validation error', null, errorMessages));
        return;
      }

      const result = await this.movieService.getMovieSeats(req.params.id, parsedQuery.data);
      res.status(result.success ? 200 : failureStatus(result.message)).json(result);
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /v1/movies
   * Creates a movie together with its 10x6 seat matrix.
   *
   * @returns 201 on success, 409 if a movie with the same name exists.
   */
  createMovie = async (
    req: Request<{}, {}, CreateMovieInputTypes>,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await this.movieService.createMovie(req.body);
      res.status(result.success ? 201 : failureStatus(result.message)).json(result);
    } catch (error) {
      next(error);
    }
  };

  /**
   * PATCH /v1/movies/:id
   * Partially updates a movie (name, start, currentActive).
   *
   * @returns 200 on success, 404 if not found, 409 on a duplicate name.
   */
  updateMovie = async (
    req: Request<{ id: string }, {}, UpdateMovieInputTypes>,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await this.movieService.updateMovie(req.params.id, req.body);
      res.status(result.success ? 200 : failureStatus(result.message)).json(result);
    } catch (error) {
      next(error);
    }
  };

  /**
   * DELETE /v1/movies/:id
   * Deletes a movie. A movie with tickets cannot be deleted (409).
   */
  deleteMovie = async (
    req: Request<{ id: string }>,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await this.movieService.deleteMovie(req.params.id);
      res.status(result.success ? 200 : failureStatus(result.message)).json(result);
    } catch (error) {
      next(error);
    }
  };
}

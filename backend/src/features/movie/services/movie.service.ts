import { unifiedResponse } from 'uni-response';

import { SEAT_MATRIX } from '../../../constants/config.constants.js';
import { ERROR, SUCCESS } from '../../../constants/messages.js';
import { MovieRepository } from '../repositories/movie.repository.js';
import {
  CreateMovieInputTypes,
  MovieListQueryTypes,
  MovieSeatsQueryTypes,
  SeatInputTypes,
  UpdateMovieInputTypes,
} from '../types/movie.types.js';

export class MovieService {
  constructor(private readonly movieRepository: MovieRepository) {}

  /**
   * Build the full seat matrix (ROWS x COLS) for a movie.
   * Rows and columns are 1-based.
   */
  private generateSeatMatrix(): SeatInputTypes[] {
    const seats: SeatInputTypes[] = [];
    for (let row = 1; row <= SEAT_MATRIX.ROWS; row++) {
      for (let col = 1; col <= SEAT_MATRIX.COLS; col++) {
        seats.push({ row, col });
      }
    }
    return seats;
  }

  async getAllMovies(query: MovieListQueryTypes) {
    const movies = await this.movieRepository.findAll(query);
    return unifiedResponse(true, SUCCESS.MOVIES_FOUND, movies);
  }

  async getMovieById(movieId: string) {
    const movie = await this.movieRepository.findById(movieId);

    if (!movie) {
      return unifiedResponse(false, ERROR.MOVIE_NOT_FOUND);
    }

    return unifiedResponse(true, SUCCESS.MOVIE_FOUND, movie);
  }

  async getMovieSeats(movieId: string, query: MovieSeatsQueryTypes) {
    const seats = await this.movieRepository.findSeats(movieId, query.date);

    if (!seats) {
      return unifiedResponse(false, ERROR.MOVIE_NOT_FOUND);
    }

    return unifiedResponse(true, SUCCESS.SEATS_FOUND, seats);
  }

  async createMovie(createMovieInputObj: CreateMovieInputTypes) {
    const existingMovie = await this.movieRepository.findByName(createMovieInputObj.name);
    if (existingMovie) {
      return unifiedResponse(false, ERROR.MOVIE_EXISTS_WITH_NAME);
    }

    const newMovie = await this.movieRepository.createMovie(
      createMovieInputObj,
      this.generateSeatMatrix(),
    );
    return unifiedResponse(true, SUCCESS.MOVIE_CREATED, newMovie);
  }

  async updateMovie(movieId: string, updateMovieInputObj: UpdateMovieInputTypes) {
    const existingMovie = await this.movieRepository.findById(movieId);
    if (!existingMovie) {
      return unifiedResponse(false, ERROR.MOVIE_NOT_FOUND);
    }

    // Renaming onto another movie's name would violate the unique constraint.
    if (updateMovieInputObj.name && updateMovieInputObj.name !== existingMovie.name) {
      const movieWithName = await this.movieRepository.findByName(updateMovieInputObj.name);
      if (movieWithName) {
        return unifiedResponse(false, ERROR.MOVIE_EXISTS_WITH_NAME);
      }
    }

    const updatedMovie = await this.movieRepository.updateMovie(movieId, updateMovieInputObj);
    return unifiedResponse(true, SUCCESS.MOVIE_UPDATED, updatedMovie);
  }

  async deleteMovie(movieId: string) {
    const existingMovie = await this.movieRepository.findById(movieId);
    if (!existingMovie) {
      return unifiedResponse(false, ERROR.MOVIE_NOT_FOUND);
    }

    // Tickets reference the movie with ON DELETE RESTRICT, so a movie with
    // bookings cannot be removed — fail with a clear message instead.
    if (existingMovie._count.tickets > 0) {
      return unifiedResponse(false, ERROR.MOVIE_HAS_TICKETS);
    }

    const deletedMovie = await this.movieRepository.deleteMovie(movieId);
    return unifiedResponse(true, SUCCESS.MOVIE_DELETED, deletedMovie);
  }
}

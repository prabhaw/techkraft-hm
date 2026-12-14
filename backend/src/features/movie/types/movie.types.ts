export interface CreateMovieInputTypes {
  name: string;
  /** Release/start date, coerced to a Date by the Zod schema. */
  start?: Date;
  currentActive: boolean;
}

export interface UpdateMovieInputTypes {
  name?: string;
  start?: Date;
  currentActive?: boolean;
}

export interface MovieListQueryTypes {
  /** Only movies that are currently active / inactive. */
  currentActive?: boolean;
  /** Case-insensitive substring match on the movie name. */
  search?: string;
}

export interface SeatInputTypes {
  row: number;
  col: number;
}

export interface MovieSeatsQueryTypes {
  /** Showtime to report availability for. */
  date?: Date;
}

export interface SeatTypes {
  id: string;
  row: number;
  col: number;
  /** Whether the seat has a ticket for the requested showtime. Only present when a showtime was requested. */
  booked?: boolean;
}

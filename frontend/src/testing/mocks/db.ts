import { nanoid } from 'nanoid';

import type { Movie, Seat, Ticket, UserProfile } from '@/shared/api/types.gen';

/**
 * A small in-memory stand-in for the API's database, so tests can create
 * users, movies and tickets and then check what the UI does with them.
 */

const SEAT_ROWS = 10;
const SEAT_COLUMNS = 6;

const users: UserProfile[] = [];
const movies: Movie[] = [];
const seatsByMovie = new Map<string, Seat[]>();
const tickets: Ticket[] = [];

const reset = () => {
  users.length = 0;
  movies.length = 0;
  seatsByMovie.clear();
  tickets.length = 0;
};

const addUser = (user: UserProfile) => {
  users.push(user);

  return user;
};

const findUserByEmail = (email: string | null | undefined) =>
  users.find((user) => user.email === email);

const findUserById = (id: string) => users.find((user) => user.id === id);

const withCounts = (movie: Movie): Movie => ({
  ...movie,
  _count: {
    seat: seatsByMovie.get(movie.id)?.length ?? 0,
    tickets: tickets.filter((ticket) => ticket.movieId === movie.id).length,
  },
});

const addMovie = ({
  name,
  start = null,
  currentActive = true,
}: {
  name: string;
  start?: string | null;
  currentActive?: boolean;
}) => {
  const now = new Date().toISOString();
  const movie: Movie = {
    id: nanoid(),
    name,
    start,
    currentActive,
    createdAt: now,
    updatedAt: now,
    _count: { seat: SEAT_ROWS * SEAT_COLUMNS, tickets: 0 },
  };

  movies.unshift(movie);
  seatsByMovie.set(
    movie.id,
    Array.from({ length: SEAT_ROWS }, (_, row) =>
      Array.from({ length: SEAT_COLUMNS }, (_, col) => ({
        id: nanoid(),
        row: row + 1,
        col: col + 1,
      })),
    ).flat(),
  );

  return movie;
};

const getMovies = () => movies.map(withCounts);

const findMovie = (id: string) => {
  const movie = movies.find((entry) => entry.id === id);

  return movie ? withCounts(movie) : undefined;
};

const getSeats = (movieId: string) => seatsByMovie.get(movieId) ?? [];

const findSeat = (movieId: string, seatId: string) =>
  getSeats(movieId).find((seat) => seat.id === seatId);

const addTicket = ({
  userId,
  movieId,
  seatId,
  date,
}: {
  userId: string;
  movieId: string;
  seatId: string;
  date: string;
}) => {
  const seat = findSeat(movieId, seatId);
  const movie = findMovie(movieId);

  if (!seat || !movie) {
    return undefined;
  }

  const now = new Date().toISOString();
  const ticket: Ticket = {
    id: nanoid(),
    date,
    createdAt: now,
    updatedAt: now,
    userId,
    movieId,
    seatId,
    movie: { name: movie.name },
    seat: { row: seat.row, col: seat.col },
  };

  tickets.push(ticket);

  return ticket;
};

const findTicketBySeatAndDate = (seatId: string, date: string) =>
  tickets.find((ticket) => ticket.seatId === seatId && ticket.date === date);

const findTicket = (id: string) => tickets.find((ticket) => ticket.id === id);

const getTicketsByUserId = (userId: string) =>
  tickets
    .filter((ticket) => ticket.userId === userId)
    .sort((a, b) => a.date.localeCompare(b.date));

const removeTicket = (id: string) => {
  const index = tickets.findIndex((ticket) => ticket.id === id);

  if (index === -1) {
    return undefined;
  }

  return tickets.splice(index, 1)[0];
};

export const db = {
  reset,
  addUser,
  findUserByEmail,
  findUserById,
  addMovie,
  getMovies,
  findMovie,
  getSeats,
  findSeat,
  addTicket,
  findTicketBySeatAndDate,
  findTicket,
  getTicketsByUserId,
  removeTicket,
};

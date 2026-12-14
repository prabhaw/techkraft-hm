import { default as dayjs } from 'dayjs';

import {
  createMovie,
  createUser,
  db,
  renderApp,
  screen,
  userEvent,
  waitFor,
} from '@/testing/test-utils';

import { BuyTicketForm } from '../buy-ticket-form';

const showtime = () =>
  dayjs()
    .add(1, 'day')
    .hour(18)
    .minute(0)
    .second(0)
    .millisecond(0)
    .toISOString();

const chooseShowtime = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Tomorrow' }));
  await userEvent.click(screen.getByRole('button', { name: '6:00 PM' }));
};

const chooseShowtimeAndSeat = async () => {
  await chooseShowtime();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Row 1, seat 2' }),
  );
};

test('should book a seat with only an email, without signing in', async () => {
  const user = await createUser();
  const movie = await createMovie({ name: 'Dune' });

  await renderApp(<BuyTicketForm movie={movie} />);

  await userEvent.type(screen.getByLabelText(/email address/i), user.email);
  await chooseShowtimeAndSeat();
  await userEvent.click(screen.getByRole('button', { name: /book seat/i }));

  expect(await screen.findByText('Seat booked')).toBeInTheDocument();
  expect(screen.getByText('Row 1, Seat 2')).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: /view my tickets/i }),
  ).toHaveAttribute('href', `/tickets?email=${encodeURIComponent(user.email)}`);

  const tickets = db.getTicketsByUserId(user.id);
  expect(tickets).toHaveLength(1);
  expect(tickets[0]).toMatchObject({
    movieId: movie.id,
    seat: { row: 1, col: 2 },
    date: showtime(),
  });

  // The seat is taken now, so it can no longer be picked.
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Row 1, seat 2, booked' }),
    ).toBeDisabled(),
  );
});

test('should book two seats at once', async () => {
  const user = await createUser();
  const movie = await createMovie({ name: 'Dune' });

  await renderApp(<BuyTicketForm movie={movie} />);

  await userEvent.type(screen.getByLabelText(/email address/i), user.email);
  await chooseShowtime();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Row 1, seat 2' }),
  );
  await userEvent.click(screen.getByRole('button', { name: 'Row 1, seat 3' }));
  await userEvent.click(screen.getByRole('button', { name: 'Book 2 seats' }));

  expect(await screen.findByText('2 seats booked')).toBeInTheDocument();
  expect(screen.getByText('Row 1, Seat 2')).toBeInTheDocument();
  expect(screen.getByText('Row 1, Seat 3')).toBeInTheDocument();

  const tickets = db.getTicketsByUserId(user.id);
  expect(tickets).toHaveLength(2);
  expect(tickets.map((ticket) => ticket.seat)).toEqual([
    { row: 1, col: 2 },
    { row: 1, col: 3 },
  ]);
  expect(tickets.every((ticket) => ticket.date === showtime())).toBe(true);

  // Both seats are taken now, so neither can be picked again.
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Row 1, seat 2, booked' }),
    ).toBeDisabled(),
  );
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Row 1, seat 3, booked' }),
    ).toBeDisabled(),
  );
});

test('should ask for a showtime and a seat before booking', async () => {
  const movie = await createMovie({ name: 'Dune' });

  await renderApp(<BuyTicketForm movie={movie} />);

  await userEvent.type(
    screen.getByLabelText(/email address/i),
    'ada@example.com',
  );
  await userEvent.click(screen.getByRole('button', { name: /book seat/i }));

  expect(await screen.findByText('Choose a showtime')).toBeInTheDocument();

  await chooseShowtime();
  await screen.findByRole('button', { name: 'Row 1, seat 1' });
  await userEvent.click(screen.getByRole('button', { name: /book seat/i }));

  expect(await screen.findByText('Choose a seat')).toBeInTheDocument();
  expect(db.getTicketsByUserId('missing')).toHaveLength(0);
});

test('should offer to register when the email is unknown', async () => {
  const movie = await createMovie({ name: 'Dune' });

  await renderApp(<BuyTicketForm movie={movie} />);

  await userEvent.type(
    screen.getByLabelText(/email address/i),
    'nobody@example.com',
  );
  await chooseShowtimeAndSeat();
  await userEvent.click(screen.getByRole('button', { name: /book seat/i }));

  expect(await screen.findByText('User not found')).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: /register with this email/i }),
  ).toHaveAttribute(
    'href',
    `/auth/register?redirectTo=${encodeURIComponent(`/movies/${movie.id}`)}&email=nobody%40example.com`,
  );
  expect(db.getTicketsByUserId('missing')).toHaveLength(0);
});

test('should report a seat that someone else took first', async () => {
  const user = await createUser();
  const other = await createUser();
  const movie = await createMovie({ name: 'Dune' });

  await renderApp(<BuyTicketForm movie={movie} />);

  await userEvent.type(screen.getByLabelText(/email address/i), user.email);
  await chooseShowtimeAndSeat();

  db.addTicket({
    userId: other.id,
    movieId: movie.id,
    seatId: db.getSeats(movie.id)[1].id,
    date: showtime(),
  });

  await userEvent.click(screen.getByRole('button', { name: /book seat/i }));

  expect(
    await screen.findByText(
      'One or more seats are already booked for this showtime',
    ),
  ).toBeInTheDocument();
  expect(db.getTicketsByUserId(user.id)).toHaveLength(0);
});

test('should book none of the seats when one of them was taken', async () => {
  const user = await createUser();
  const other = await createUser();
  const movie = await createMovie({ name: 'Dune' });

  await renderApp(<BuyTicketForm movie={movie} />);

  await userEvent.type(screen.getByLabelText(/email address/i), user.email);
  await chooseShowtime();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Row 1, seat 2' }),
  );
  await userEvent.click(screen.getByRole('button', { name: 'Row 1, seat 3' }));

  db.addTicket({
    userId: other.id,
    movieId: movie.id,
    seatId: db.getSeats(movie.id)[2].id,
    date: showtime(),
  });

  await userEvent.click(screen.getByRole('button', { name: 'Book 2 seats' }));

  expect(
    await screen.findByText(
      'One or more seats are already booked for this showtime',
    ),
  ).toBeInTheDocument();
  // The free seat was not booked either.
  expect(db.getTicketsByUserId(user.id)).toHaveLength(0);

  // The taken seat drops out of the choice, the free one stays in it.
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Row 1, seat 3, booked' }),
    ).toBeDisabled(),
  );
  expect(screen.getByRole('button', { name: 'Row 1, seat 2' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('should stop selecting seats at the limit', async () => {
  const movie = await createMovie({ name: 'Dune' });

  await renderApp(<BuyTicketForm movie={movie} />);

  await chooseShowtime();
  await screen.findByRole('button', { name: 'Row 1, seat 1' });

  const seats = [
    ...Array.from({ length: 6 }, (_, index) => `Row 1, seat ${index + 1}`),
    ...Array.from({ length: 4 }, (_, index) => `Row 2, seat ${index + 1}`),
  ];

  for (const seat of seats) {
    await userEvent.click(screen.getByRole('button', { name: seat }));
  }

  expect(screen.getByText('10 of 10 selected')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Book 10 seats' })).toBeEnabled();
  expect(
    screen.getByRole('button', { name: 'Row 2, seat 5, limit reached' }),
  ).toBeDisabled();

  // Giving a seat up makes room for another one.
  await userEvent.click(screen.getByRole('button', { name: 'Row 1, seat 1' }));

  expect(screen.getByText('9 of 10 selected')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Row 2, seat 5' })).toBeEnabled();
});

import { default as dayjs } from 'dayjs';

import {
  createConcert,
  createUser,
  db,
  renderApp,
  screen,
  userEvent,
  waitFor,
} from '@/testing/test-utils';

import { BuyTicketForm } from '../buy-ticket-form';

/** Every show starts at 8 PM — only the day is chosen. */
const showDate = () =>
  dayjs()
    .add(1, 'day')
    .hour(20)
    .minute(0)
    .second(0)
    .millisecond(0)
    .toISOString();

const chooseDay = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Tomorrow' }));
};

const chooseDayAndSeat = async () => {
  await chooseDay();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Row 1, seat 2, VIP' }),
  );
};

test('should book a seat with only an email, charging the wallet', async () => {
  const user = await createUser({ walletBalance: 100_000 });
  const concert = await createConcert({ name: 'Neon Skyline Tour' });

  await renderApp(<BuyTicketForm concert={concert} />);

  await userEvent.type(screen.getByLabelText(/email address/i), user.email);
  await chooseDayAndSeat();
  await userEvent.click(screen.getByRole('button', { name: /book seat/i }));

  expect(await screen.findByText('Seat booked')).toBeInTheDocument();
  expect(screen.getByText(/Row 1, Seat 2/)).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: /view my tickets/i }),
  ).toHaveAttribute('href', `/tickets?email=${encodeURIComponent(user.email)}`);

  const tickets = db.getTicketsByUserId(user.id);
  expect(tickets).toHaveLength(1);
  expect(tickets[0]).toMatchObject({
    concertId: concert.id,
    tier: 'VIP',
    priceCents: 10_000,
    seat: { row: 1, col: 2 },
    date: showDate(),
  });

  // The wallet was charged the seat's price.
  expect(db.findUserById(user.id)?.walletBalance).toBe(90_000);

  // The seat is taken now, so it can no longer be picked.
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Row 1, seat 2, VIP, booked' }),
    ).toBeDisabled(),
  );
});

test('should book two seats of different tiers at once', async () => {
  const user = await createUser({ walletBalance: 100_000 });
  const concert = await createConcert({ name: 'Neon Skyline Tour' });

  await renderApp(<BuyTicketForm concert={concert} />);

  await userEvent.type(screen.getByLabelText(/email address/i), user.email);
  await chooseDay();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Row 1, seat 2, VIP' }),
  );
  await userEvent.click(
    screen.getByRole('button', { name: 'Row 5, seat 1, GA' }),
  );
  await userEvent.click(screen.getByRole('button', { name: /book 2 seats/i }));

  expect(await screen.findByText('2 seats booked')).toBeInTheDocument();
  expect(screen.getByText(/Row 1, Seat 2/)).toBeInTheDocument();
  expect(screen.getByText(/Row 5, Seat 1/)).toBeInTheDocument();

  const tickets = db.getTicketsByUserId(user.id);
  expect(tickets).toHaveLength(2);
  expect(tickets.map((ticket) => ticket.tier).sort()).toEqual(['GA', 'VIP']);
  // $100 (VIP) + $10 (GA) charged.
  expect(db.findUserById(user.id)?.walletBalance).toBe(100_000 - 11_000);
});

test('should ask for a day and a seat before booking', async () => {
  const concert = await createConcert({ name: 'Neon Skyline Tour' });

  await renderApp(<BuyTicketForm concert={concert} />);

  await userEvent.type(
    screen.getByLabelText(/email address/i),
    'ada@example.com',
  );
  await userEvent.click(screen.getByRole('button', { name: /book seat/i }));

  expect(await screen.findByText('Choose a show day')).toBeInTheDocument();

  await chooseDay();
  await screen.findByRole('button', { name: 'Row 1, seat 1, VIP' });
  await userEvent.click(screen.getByRole('button', { name: /book seat/i }));

  expect(await screen.findByText('Choose a seat')).toBeInTheDocument();
  expect(db.getTicketsByUserId('missing')).toHaveLength(0);
});

test('should offer to register when the email is unknown', async () => {
  const concert = await createConcert({ name: 'Neon Skyline Tour' });

  await renderApp(<BuyTicketForm concert={concert} />);

  await userEvent.type(
    screen.getByLabelText(/email address/i),
    'nobody@example.com',
  );
  await chooseDayAndSeat();
  await userEvent.click(screen.getByRole('button', { name: /book seat/i }));

  expect(await screen.findByText('User not found')).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: /register with this email/i }),
  ).toHaveAttribute(
    'href',
    `/auth/register?redirectTo=${encodeURIComponent(`/concerts/${concert.id}`)}&email=nobody%40example.com`,
  );
  expect(db.getTicketsByUserId('missing')).toHaveLength(0);
});

test('should refuse a booking the wallet cannot cover', async () => {
  const user = await createUser({ walletBalance: 2_00 });
  const concert = await createConcert({ name: 'Neon Skyline Tour' });

  await renderApp(<BuyTicketForm concert={concert} />);

  await userEvent.type(screen.getByLabelText(/email address/i), user.email);
  await chooseDayAndSeat();
  await userEvent.click(screen.getByRole('button', { name: /book seat/i }));

  expect(
    await screen.findByText('Insufficient wallet balance'),
  ).toBeInTheDocument();
  expect(db.getTicketsByUserId(user.id)).toHaveLength(0);
  expect(db.findUserById(user.id)?.walletBalance).toBe(2_00);
});

test('should hold the selected seats for the user', async () => {
  const user = await createUser({ walletBalance: 100_000 });
  const other = await createUser({ walletBalance: 100_000 });
  const concert = await createConcert({ name: 'Neon Skyline Tour' });

  await renderApp(<BuyTicketForm concert={concert} />);

  await userEvent.type(screen.getByLabelText(/email address/i), user.email);
  await chooseDayAndSeat();

  // The hold lands shortly after the selection settles.
  await waitFor(() => {
    const held = db.getHold(
      concert.id,
      showDate(),
      db.getSeats(concert.id)[1].id,
    );
    expect(held).toMatchObject({ userId: user.id });
  });

  // Someone else cannot hold the same seat meanwhile.
  expect(db.getSeats(concert.id)[1].priceCents).toBe(10_000);
  db.setHold(concert.id, showDate(), db.getSeats(concert.id)[2].id, other.id);

  // And the booking still works for the holder.
  await userEvent.click(screen.getByRole('button', { name: /book seat/i }));
  expect(await screen.findByText('Seat booked')).toBeInTheDocument();
});

test('should report a seat that someone else took first', async () => {
  const user = await createUser({ walletBalance: 100_000 });
  const other = await createUser({ walletBalance: 100_000 });
  const concert = await createConcert({ name: 'Neon Skyline Tour' });

  await renderApp(<BuyTicketForm concert={concert} />);

  await userEvent.type(screen.getByLabelText(/email address/i), user.email);
  await chooseDayAndSeat();

  db.addTicket({
    userId: other.id,
    concertId: concert.id,
    seatId: db.getSeats(concert.id)[1].id,
    date: showDate(),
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
  const user = await createUser({ walletBalance: 100_000 });
  const other = await createUser({ walletBalance: 100_000 });
  const concert = await createConcert({ name: 'Neon Skyline Tour' });

  await renderApp(<BuyTicketForm concert={concert} />);

  await userEvent.type(screen.getByLabelText(/email address/i), user.email);
  await chooseDay();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Row 1, seat 2, VIP' }),
  );
  await userEvent.click(
    screen.getByRole('button', { name: 'Row 1, seat 3, VIP' }),
  );

  db.addTicket({
    userId: other.id,
    concertId: concert.id,
    seatId: db.getSeats(concert.id)[2].id,
    date: showDate(),
  });

  await userEvent.click(screen.getByRole('button', { name: /book 2 seats/i }));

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
      screen.getByRole('button', { name: 'Row 1, seat 3, VIP, booked' }),
    ).toBeDisabled(),
  );
  expect(
    screen.getByRole('button', { name: 'Row 1, seat 2, VIP' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('should stop selecting seats at the limit', async () => {
  const concert = await createConcert({ name: 'Neon Skyline Tour' });

  await renderApp(<BuyTicketForm concert={concert} />);

  await chooseDay();
  await screen.findByRole('button', { name: 'Row 1, seat 1, VIP' });

  const seats = [
    ...Array.from({ length: 6 }, (_, index) => `Row 1, seat ${index + 1}, VIP`),
    ...Array.from(
      { length: 4 },
      (_, index) => `Row 2, seat ${index + 1}, Front Row`,
    ),
  ];

  for (const seat of seats) {
    await userEvent.click(screen.getByRole('button', { name: seat }));
  }

  expect(screen.getByText('10 of 10 selected')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /book 10 seats/i })).toBeEnabled();
  expect(
    screen.getByRole('button', {
      name: 'Row 2, seat 5, Front Row, limit reached',
    }),
  ).toBeDisabled();

  // Giving a seat up makes room for another one.
  await userEvent.click(
    screen.getByRole('button', { name: 'Row 1, seat 1, VIP' }),
  );

  expect(screen.getByText('9 of 10 selected')).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Row 2, seat 5, Front Row' }),
  ).toBeEnabled();
});

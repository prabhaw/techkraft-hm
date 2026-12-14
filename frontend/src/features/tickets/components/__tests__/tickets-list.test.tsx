import { default as dayjs } from 'dayjs';

import {
  createConcert,
  createUser,
  db,
  renderApp,
  screen,
  userEvent,
} from '@/testing/test-utils';

import { TicketsList } from '../tickets-list';

const bookTicket = (
  userId: string,
  concertId: string,
  seatIndex: number,
  date: string,
) =>
  db.addTicket({
    userId,
    concertId,
    seatId: db.getSeats(concertId)[seatIndex].id,
    date,
  });

test('should list the tickets of an email and cancel one, refunding the wallet', async () => {
  const user = await createUser({ walletBalance: 0 });
  const concert = await createConcert({ name: 'Neon Skyline Tour' });
  const show = dayjs().add(1, 'day').hour(20).toISOString();
  bookTicket(user.id, concert.id, 1, show);

  await renderApp(<TicketsList email={user.email} />);

  expect(await screen.findByText('Neon Skyline Tour')).toBeInTheDocument();
  expect(screen.getByText(/Row 1, Seat 2/)).toBeInTheDocument();
  expect(screen.getByText(/paid \$100\.00/)).toBeInTheDocument();
  expect(
    screen.getByRole('heading', { name: 'Upcoming (1)' }),
  ).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: /cancel ticket/i }));
  await userEvent.click(screen.getByRole('button', { name: /yes, cancel/i }));

  await screen.findByText('No tickets booked with this email yet.');
  expect(db.getTicketsByUserId(user.id)).toHaveLength(0);
  // The paid price went back to the wallet.
  expect(db.findUserById(user.id)?.walletBalance).toBe(10_000);
});

test('should separate past shows from upcoming ones', async () => {
  const user = await createUser();
  const concert = await createConcert({ name: 'Neon Skyline Tour' });
  bookTicket(user.id, concert.id, 0, dayjs().subtract(2, 'day').toISOString());
  bookTicket(user.id, concert.id, 1, dayjs().add(2, 'day').toISOString());

  await renderApp(<TicketsList email={user.email} />);

  expect(
    await screen.findByRole('heading', { name: 'Upcoming (1)' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Past (1)' })).toBeInTheDocument();
});

test('should say when no user is registered with the email', async () => {
  await renderApp(<TicketsList email="nobody@example.com" />);

  expect(
    await screen.findByText('No user is registered with this email.'),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: /register with this email/i }),
  ).toHaveAttribute(
    'href',
    '/auth/register?redirectTo=%2Ftickets%3Femail%3Dnobody%2540example.com&email=nobody%40example.com',
  );
});

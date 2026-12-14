import {
  createConcert,
  renderApp,
  screen,
  userEvent,
  waitFor,
} from '@/testing/test-utils';

import { ConcertsList } from '../concerts-list';

test('should show a card for every concert, with the tier catalogue', async () => {
  await createConcert({ name: 'Neon Skyline Tour' });
  await createConcert({ name: 'Golden Hour Live', currentActive: false });

  await renderApp(<ConcertsList />);

  expect(
    await screen.findByRole('heading', { name: 'Neon Skyline Tour' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('heading', { name: 'Golden Hour Live' }),
  ).toBeInTheDocument();
  expect(screen.getByText('Booking open')).toBeInTheDocument();

  // The ticket catalogue is on every card.
  expect(screen.getAllByText('VIP').length).toBeGreaterThan(0);
  expect(screen.getAllByText('$100.00').length).toBeGreaterThan(0);
  expect(screen.getAllByText('Front Row').length).toBeGreaterThan(0);
  expect(screen.getAllByText('$50.00').length).toBeGreaterThan(0);
  expect(screen.getAllByText('GA').length).toBeGreaterThan(0);
  expect(screen.getAllByText('$10.00').length).toBeGreaterThan(0);

  // Only the open concert can be booked.
  expect(
    screen.getByRole('link', { name: /book tickets/i }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: /booking closed/i }),
  ).toBeDisabled();
});

test('should search by name and filter to concerts open for booking', async () => {
  await createConcert({ name: 'Neon Skyline Tour' });
  await createConcert({ name: 'Golden Hour Live', currentActive: false });

  await renderApp(<ConcertsList />);
  await screen.findByRole('heading', { name: 'Neon Skyline Tour' });

  await userEvent.type(screen.getByLabelText(/search concerts/i), 'gol');

  await waitFor(() =>
    expect(
      screen.queryByRole('heading', { name: 'Neon Skyline Tour' }),
    ).not.toBeInTheDocument(),
  );
  expect(
    screen.getByRole('heading', { name: 'Golden Hour Live' }),
  ).toBeInTheDocument();

  await userEvent.clear(screen.getByLabelText(/search concerts/i));
  await userEvent.click(screen.getByLabelText(/booking open only/i));

  expect(
    await screen.findByRole('heading', { name: 'Neon Skyline Tour' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('heading', { name: 'Golden Hour Live' }),
  ).not.toBeInTheDocument();
});

test('should explain an empty result', async () => {
  await renderApp(<ConcertsList />);

  expect(
    await screen.findByText('There are no concerts to show yet.'),
  ).toBeInTheDocument();
});

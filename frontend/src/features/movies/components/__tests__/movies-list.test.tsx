import {
  createMovie,
  renderApp,
  screen,
  userEvent,
  waitFor,
} from '@/testing/test-utils';

import { MoviesList } from '../movies-list';

test('should show a card for every movie', async () => {
  await createMovie({ name: 'Dune' });
  await createMovie({ name: 'Arrival', currentActive: false });

  await renderApp(<MoviesList />);

  expect(
    await screen.findByRole('heading', { name: 'Dune' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Arrival' })).toBeInTheDocument();
  expect(screen.getByText('Booking open')).toBeInTheDocument();
  // Only the open movie can be booked.
  expect(
    screen.getByRole('link', { name: /book tickets/i }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: /booking closed/i }),
  ).toBeDisabled();
});

test('should search by name and filter to movies open for booking', async () => {
  await createMovie({ name: 'Dune' });
  await createMovie({ name: 'Arrival', currentActive: false });

  await renderApp(<MoviesList />);
  await screen.findByRole('heading', { name: 'Dune' });

  await userEvent.type(screen.getByLabelText(/search movies/i), 'arr');

  await waitFor(() =>
    expect(
      screen.queryByRole('heading', { name: 'Dune' }),
    ).not.toBeInTheDocument(),
  );
  expect(screen.getByRole('heading', { name: 'Arrival' })).toBeInTheDocument();

  await userEvent.clear(screen.getByLabelText(/search movies/i));
  await userEvent.click(screen.getByLabelText(/booking open only/i));

  expect(
    await screen.findByRole('heading', { name: 'Dune' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('heading', { name: 'Arrival' }),
  ).not.toBeInTheDocument();
});

test('should explain an empty result', async () => {
  await renderApp(<MoviesList />);

  expect(
    await screen.findByText('There are no movies to show yet.'),
  ).toBeInTheDocument();
});

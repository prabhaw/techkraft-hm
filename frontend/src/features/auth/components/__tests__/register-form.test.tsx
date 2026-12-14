import {
  createUser,
  db,
  renderApp,
  screen,
  userEvent,
  waitFor,
} from '@/testing/test-utils';

import { RegisterForm } from '../register-form';

test('should register a new user and sign them in', async () => {
  const onSuccess = vi.fn();

  await renderApp(<RegisterForm onSuccess={onSuccess} />);

  await userEvent.type(screen.getByLabelText(/first name/i), 'Ada');
  await userEvent.type(screen.getByLabelText(/last name/i), 'Lovelace');
  await userEvent.type(
    screen.getByLabelText(/email address/i),
    'ada@example.com',
  );
  await userEvent.click(
    screen.getByRole('button', { name: /create account/i }),
  );

  await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
  expect(localStorage.getItem('auth-email')).toBe('ada@example.com');
  expect(db.findUserByEmail('ada@example.com')).toMatchObject({
    firstName: 'Ada',
    lastName: 'Lovelace',
  });
});

test('should register without a last name', async () => {
  const onSuccess = vi.fn();

  await renderApp(<RegisterForm onSuccess={onSuccess} />);

  await userEvent.type(screen.getByLabelText(/first name/i), 'Ada');
  await userEvent.type(
    screen.getByLabelText(/email address/i),
    'ada@example.com',
  );
  await userEvent.click(
    screen.getByRole('button', { name: /create account/i }),
  );

  await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
  expect(db.findUserByEmail('ada@example.com')?.lastName).toBeNull();
});

test('should point to log in when the email is already registered', async () => {
  await createUser({ email: 'ada@example.com' });
  const onSuccess = vi.fn();

  await renderApp(<RegisterForm onSuccess={onSuccess} />);

  await userEvent.type(screen.getByLabelText(/first name/i), 'Ada');
  await userEvent.type(
    screen.getByLabelText(/email address/i),
    'ada@example.com',
  );
  await userEvent.click(
    screen.getByRole('button', { name: /create account/i }),
  );

  expect(
    await screen.findByText('User already exists with the provided Email'),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: /log in with this email/i }),
  ).toHaveAttribute('href', '/auth/login?email=ada%40example.com');
  expect(onSuccess).not.toHaveBeenCalled();
});

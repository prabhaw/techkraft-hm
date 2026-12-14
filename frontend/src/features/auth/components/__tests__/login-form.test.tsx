import {
  createUser,
  renderApp,
  screen,
  userEvent,
  waitFor,
} from '@/testing/test-utils';

import { LoginForm } from '../login-form';

test('should sign in with a registered email and call onSuccess', async () => {
  const user = await createUser();
  const onSuccess = vi.fn();

  await renderApp(<LoginForm onSuccess={onSuccess} />);

  await userEvent.type(screen.getByLabelText(/email address/i), user.email);
  await userEvent.click(screen.getByRole('button', { name: /log in/i }));

  await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
  expect(localStorage.getItem('auth-email')).toBe(user.email);
});

test('should offer to register when the email is unknown', async () => {
  const onSuccess = vi.fn();

  await renderApp(<LoginForm onSuccess={onSuccess} />);

  await userEvent.type(
    screen.getByLabelText(/email address/i),
    'nobody@example.com',
  );
  await userEvent.click(screen.getByRole('button', { name: /log in/i }));

  expect(await screen.findByText('User not found')).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: /create an account with this email/i }),
  ).toHaveAttribute('href', '/auth/register?email=nobody%40example.com');
  expect(onSuccess).not.toHaveBeenCalled();
});

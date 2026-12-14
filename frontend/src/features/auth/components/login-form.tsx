import { useSearchParams } from 'react-router';

import { Button } from '@/components/ui/button';
import { ApiErrorMessage, Form, Input } from '@/components/ui/form';
import { Link } from '@/components/ui/link';
import { paths } from '@/config/paths';
import { ApiError } from '@/lib/api-error';
import { useLogin, loginInputSchema } from '@/lib/auth';
import { getRedirectTo } from '@/utils/redirect';

type LoginFormProps = {
  onSuccess: () => void;
  defaultEmail?: string;
};

export const LoginForm = ({ onSuccess, defaultEmail = '' }: LoginFormProps) => {
  const [searchParams] = useSearchParams();
  const redirectTo = getRedirectTo(searchParams.get('redirectTo'));
  const login = useLogin({ onSuccess });
  const userNotFound =
    login.error instanceof ApiError && login.error.status === 404;

  return (
    <div className="space-y-6">
      <p className="text-sm text-gray-600">
        Enter the email you registered with. There is no password.
      </p>

      <Form
        onSubmit={(values) => {
          login.mutate(values);
        }}
        schema={loginInputSchema}
        options={{ defaultValues: { email: defaultEmail } }}
      >
        {({ register, formState, watch }) => {
          const email = watch('email');

          return (
            <>
              <Input
                type="email"
                label="Email address"
                autoComplete="email"
                error={formState.errors['email']}
                registration={register('email', {
                  onChange: () => login.reset(),
                })}
              />
              <ApiErrorMessage error={login.error} />
              {userNotFound && (
                <p className="text-sm text-gray-600">
                  <Link
                    to={paths.auth.register.getHref(redirectTo, email)}
                    className="font-medium text-blue-600 hover:underline"
                  >
                    Create an account with this email
                  </Link>
                </p>
              )}
              <Button
                isLoading={login.isPending}
                disabled={login.isPending}
                type="submit"
                className="w-full"
              >
                Log in
              </Button>
            </>
          );
        }}
      </Form>

      <p className="text-center text-sm text-gray-600">
        New here?{' '}
        <Link
          to={paths.auth.register.getHref(redirectTo)}
          className="font-medium text-blue-600 hover:underline"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
};

import { useSearchParams } from 'react-router';

import { Button } from '@/components/ui/button';
import { ApiErrorMessage, Form, Input } from '@/components/ui/form';
import { Link } from '@/components/ui/link';
import { paths } from '@/config/paths';
import { ApiError } from '@/lib/api-error';
import { useRegister, registerInputSchema } from '@/lib/auth';
import { getRedirectTo } from '@/utils/redirect';

type RegisterFormProps = {
  onSuccess: () => void;
  defaultEmail?: string;
};

export const RegisterForm = ({
  onSuccess,
  defaultEmail = '',
}: RegisterFormProps) => {
  const [searchParams] = useSearchParams();
  const redirectTo = getRedirectTo(searchParams.get('redirectTo'));
  const signUp = useRegister({ onSuccess });
  // A duplicate email comes back as a 400 without any field issues.
  const alreadyExists =
    signUp.error instanceof ApiError &&
    signUp.error.status === 400 &&
    signUp.error.issues.length === 0;

  return (
    <div className="space-y-6">
      <p className="text-sm text-gray-600">
        Your name and email are all you need to book tickets.
      </p>

      <Form
        onSubmit={(values) => {
          signUp.mutate(values);
        }}
        schema={registerInputSchema}
        options={{
          defaultValues: { email: defaultEmail, firstName: '', lastName: '' },
        }}
      >
        {({ register, formState, watch }) => {
          const email = watch('email');

          return (
            <>
              <Input
                label="First name"
                autoComplete="given-name"
                error={formState.errors['firstName']}
                registration={register('firstName')}
              />
              <Input
                type="email"
                label="Email address"
                autoComplete="email"
                error={formState.errors['email']}
                registration={register('email', {
                  onChange: () => signUp.reset(),
                })}
              />
              <ApiErrorMessage error={signUp.error} />
              {alreadyExists && (
                <p className="text-sm text-gray-600">
                  <Link
                    to={paths.auth.login.getHref(redirectTo, email)}
                    className="font-medium text-blue-600 hover:underline"
                  >
                    Log in with this email
                  </Link>
                </p>
              )}
              <Button
                isLoading={signUp.isPending}
                disabled={signUp.isPending}
                type="submit"
                className="w-full"
              >
                Create account
              </Button>
            </>
          );
        }}
      </Form>

      <p className="text-center text-sm text-gray-600">
        Already registered?{' '}
        <Link
          to={paths.auth.login.getHref(redirectTo)}
          className="font-medium text-blue-600 hover:underline"
        >
          Log in
        </Link>
      </p>
    </div>
  );
};

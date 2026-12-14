import { useNavigate, useSearchParams } from 'react-router';

import { AuthLayout } from '@/components/layouts/auth-layout';
import { paths } from '@/config/paths';
import { RegisterForm } from '@/features/auth/components/register-form';
import { getRedirectTo } from '@/utils/redirect';

const RegisterRoute = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = getRedirectTo(searchParams.get('redirectTo'));
  const email = searchParams.get('email') ?? '';

  return (
    <AuthLayout title="Create an account">
      <RegisterForm
        defaultEmail={email}
        onSuccess={() => {
          navigate(redirectTo ?? paths.home.getHref(), { replace: true });
        }}
      />
    </AuthLayout>
  );
};

export default RegisterRoute;

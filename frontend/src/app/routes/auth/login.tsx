import { useNavigate, useSearchParams } from 'react-router';

import { AuthLayout } from '@/components/layouts/auth-layout';
import { paths } from '@/config/paths';
import { LoginForm } from '@/features/auth/components/login-form';
import { getRedirectTo } from '@/utils/redirect';

const LoginRoute = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = getRedirectTo(searchParams.get('redirectTo'));
  const email = searchParams.get('email') ?? '';

  return (
    <AuthLayout title="Log in">
      <LoginForm
        defaultEmail={email}
        onSuccess={() => {
          navigate(redirectTo ?? paths.home.getHref(), { replace: true });
        }}
      />
    </AuthLayout>
  );
};

export default LoginRoute;

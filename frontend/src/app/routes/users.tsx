import { AppLayout, ContentLayout } from '@/components/layouts';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/components/ui/link';
import { paths } from '@/config/paths';
import { UserProfileCard } from '@/features/users/components/user-profile-card';
import { useUser } from '@/lib/auth';

const UsersRoute = () => {
  const user = useUser();

  return (
    <AppLayout>
      <ContentLayout
        title="Profile"
        description="The details registered with your email."
      >
        {user.data ? (
          <UserProfileCard user={user.data} />
        ) : (
          <div className="rounded-lg border bg-white p-8 text-center shadow-sm">
            <p className="text-gray-600">
              Log in with your email to see your profile.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <Link
                to={paths.auth.login.getHref(paths.users.getHref())}
                className={buttonVariants()}
              >
                Log in
              </Link>
              <Link
                to={paths.auth.register.getHref(paths.users.getHref())}
                className={buttonVariants({ variant: 'outline' })}
              >
                Register
              </Link>
            </div>
          </div>
        )}
      </ContentLayout>
    </AppLayout>
  );
};

export default UsersRoute;

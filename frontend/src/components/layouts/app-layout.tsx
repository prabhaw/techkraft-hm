import { Clapperboard, LogOut } from 'lucide-react';
import * as React from 'react';
import { NavLink } from 'react-router';

import { Button, buttonVariants } from '@/components/ui/button';
import { Link } from '@/components/ui/link';
import { paths } from '@/config/paths';
import { useLogout, useUser } from '@/lib/auth';
import { cn } from '@/utils/cn';

type AppLayoutProps = {
  children: React.ReactNode;
};

const navItems = [
  { label: 'Movies', to: paths.home.getHref() },
  { label: 'My tickets', to: paths.tickets.getHref() },
  { label: 'Profile', to: paths.users.getHref() },
];

const navLinkClassName = ({ isActive }: { isActive: boolean }) =>
  cn(
    'rounded-md px-3 py-2 text-sm font-medium transition-colors',
    isActive
      ? 'bg-gray-100 text-gray-900'
      : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900',
  );

export const AppLayout = ({ children }: AppLayoutProps) => {
  const user = useUser();
  const logout = useLogout();

  return (
    <div className="flex min-h-screen flex-col bg-gray-50">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6 md:px-8">
          <Link
            to={paths.home.getHref()}
            className="flex items-center gap-2 font-semibold text-gray-900"
          >
            <Clapperboard className="size-5 text-blue-600" aria-hidden="true" />
            Movie Booking
          </Link>

          <div className="ml-auto flex items-center gap-2 sm:order-last">
            {user.data ? (
              <>
                <span className="hidden text-sm text-gray-600 md:inline">
                  {user.data.email}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  isLoading={logout.isPending}
                  icon={<LogOut className="size-4" aria-hidden="true" />}
                  onClick={() => logout.mutate({})}
                >
                  Sign out
                </Button>
              </>
            ) : (
              <>
                <Link
                  to={paths.auth.login.getHref()}
                  className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                >
                  Log in
                </Link>
                <Link
                  to={paths.auth.register.getHref()}
                  className={buttonVariants({ size: 'sm' })}
                >
                  Register
                </Link>
              </>
            )}
          </div>

          <nav
            aria-label="Main"
            className="order-last flex w-full items-center gap-1 border-t border-gray-100 pt-2 sm:order-none sm:w-auto sm:border-t-0 sm:pt-0"
          >
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end
                className={navLinkClassName}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t bg-white py-4 text-center text-sm text-gray-500">
        Movie Booking
      </footer>
    </div>
  );
};

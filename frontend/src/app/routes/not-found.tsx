import { AppLayout } from '@/components/layouts';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/components/ui/link';
import { paths } from '@/config/paths';

const NotFoundRoute = () => {
  return (
    <AppLayout>
      <div className="flex flex-col items-center py-24 text-center">
        <h1 className="text-2xl font-semibold text-gray-900">Page not found</h1>
        <p className="mt-2 text-gray-600">
          Sorry, the page you are looking for does not exist.
        </p>
        <Link
          to={paths.home.getHref()}
          replace
          className={buttonVariants({ className: 'mt-6' })}
        >
          Go to concerts
        </Link>
      </div>
    </AppLayout>
  );
};

export default NotFoundRoute;

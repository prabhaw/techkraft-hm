import { Button, buttonVariants } from '@/components/ui/button';
import { Link } from '@/components/ui/link';
import { paths } from '@/config/paths';
import type { Movie } from '@/shared/api/types.gen';
import { formatDate } from '@/utils/format';

type MovieCardProps = {
  movie: Movie;
};

export const MovieCard = ({ movie }: MovieCardProps) => {
  const { seat, tickets } = movie._count;

  return (
    <article className="flex flex-col rounded-lg border bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-semibold text-gray-900">{movie.name}</h2>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
            movie.currentActive
              ? 'bg-green-100 text-green-800'
              : 'bg-gray-100 text-gray-600'
          }`}
        >
          {movie.currentActive ? 'Booking open' : 'Booking closed'}
        </span>
      </div>

      <dl className="mt-4 space-y-2 text-sm text-gray-600">
        <div className="flex justify-between gap-4">
          <dt>Starts</dt>
          <dd className="text-right">
            {movie.start ? formatDate(movie.start) : 'Not set'}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>Seats per showtime</dt>
          <dd>{seat}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>Tickets booked</dt>
          <dd>{tickets}</dd>
        </div>
      </dl>

      <div className="mt-5">
        {movie.currentActive ? (
          <Link
            to={paths.movie.getHref(movie.id)}
            className={buttonVariants({ className: 'w-full' })}
          >
            Book tickets
          </Link>
        ) : (
          <Button className="w-full" disabled>
            Booking closed
          </Button>
        )}
      </div>
    </article>
  );
};

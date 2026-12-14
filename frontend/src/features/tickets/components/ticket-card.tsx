import { default as dayjs } from 'dayjs';

import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/components/ui/link';
import { paths } from '@/config/paths';
import { useMovie } from '@/features/movies/api/get-movie';
import type { Ticket } from '@/shared/api/types.gen';
import { formatDateTime, formatSeat } from '@/utils/format';

import { CancelTicketButton } from './cancel-ticket-button';

type TicketCardProps = {
  ticket: Ticket;
  email: string;
};

const MovieName = ({ ticket }: { ticket: Ticket }) => {
  // Tickets normally carry the movie, so this only runs when one is missing.
  const movieQuery = useMovie({
    movieId: ticket.movieId,
    queryConfig: { enabled: !ticket.movie },
  });

  return <>{ticket.movie?.name ?? movieQuery.data?.name ?? 'Movie'}</>;
};

export const TicketCard = ({ ticket, email }: TicketCardProps) => {
  const isPast = dayjs(ticket.date).isBefore(dayjs());

  return (
    <article
      className={`flex flex-col justify-between gap-4 rounded-lg border bg-white p-4 shadow-sm sm:flex-row sm:items-center ${
        isPast ? 'opacity-75' : ''
      }`}
    >
      <div>
        <div className="flex items-center gap-2">
          <h3 className="font-semibold text-gray-900">
            <MovieName ticket={ticket} />
          </h3>
          {isPast && (
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">
              Past
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-gray-700">
          {formatDateTime(ticket.date)}
        </p>
        <p className="mt-1 text-sm text-gray-600">{formatSeat(ticket.seat)}</p>
        <p className="mt-1 text-xs text-gray-500">
          {`Booked ${formatDateTime(ticket.createdAt)}`}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Link
          to={paths.movie.getHref(ticket.movieId)}
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          Movie
        </Link>
        <CancelTicketButton ticket={ticket} email={email} />
      </div>
    </article>
  );
};

import { default as dayjs } from 'dayjs';

import { Button, buttonVariants } from '@/components/ui/button';
import { Link } from '@/components/ui/link';
import { Spinner } from '@/components/ui/spinner';
import { paths } from '@/config/paths';
import { ApiError } from '@/lib/api-error';
import type { Ticket } from '@/shared/api/types.gen';

import { useMyTickets } from '../api/get-tickets';

import { TicketCard } from './ticket-card';

type TicketsListProps = {
  email: string;
};

const isPast = (ticket: Ticket) => dayjs(ticket.date).isBefore(dayjs());

export const TicketsList = ({ email }: TicketsListProps) => {
  const ticketsQuery = useMyTickets({ email });

  if (ticketsQuery.isLoading) {
    return (
      <div className="flex h-48 w-full items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (ticketsQuery.isError) {
    const userNotFound =
      ticketsQuery.error instanceof ApiError &&
      ticketsQuery.error.status === 404;

    return (
      <div role="alert" className="py-12 text-center">
        <p className="text-gray-900">
          {userNotFound
            ? 'No user is registered with this email.'
            : ticketsQuery.error.message}
        </p>
        {userNotFound ? (
          <Link
            to={paths.auth.register.getHref(
              paths.tickets.getHref(email),
              email,
            )}
            className="mt-4 inline-block font-medium text-blue-600 hover:underline"
          >
            Register with this email
          </Link>
        ) : (
          <Button
            className="mt-4"
            variant="outline"
            onClick={() => ticketsQuery.refetch()}
          >
            Try again
          </Button>
        )}
      </div>
    );
  }

  const tickets = ticketsQuery.data ?? [];

  if (tickets.length === 0) {
    return (
      <div className="py-12 text-center">
        <p className="text-gray-500">No tickets booked with this email yet.</p>
        <Link
          to={paths.home.getHref()}
          className={buttonVariants({ className: 'mt-4' })}
        >
          Browse concerts
        </Link>
      </div>
    );
  }

  const upcoming = tickets.filter((ticket) => !isPast(ticket));
  const past = tickets.filter(isPast);

  return (
    <div className="space-y-8">
      {upcoming.length > 0 && (
        <section aria-labelledby="upcoming-tickets">
          <h2
            id="upcoming-tickets"
            className="mb-3 text-lg font-semibold text-gray-900"
          >
            {`Upcoming (${upcoming.length})`}
          </h2>
          <div className="space-y-3">
            {upcoming.map((ticket) => (
              <TicketCard key={ticket.id} ticket={ticket} email={email} />
            ))}
          </div>
        </section>
      )}

      {past.length > 0 && (
        <section aria-labelledby="past-tickets">
          <h2
            id="past-tickets"
            className="mb-3 text-lg font-semibold text-gray-900"
          >
            {`Past (${past.length})`}
          </h2>
          <div className="space-y-3">
            {past.map((ticket) => (
              <TicketCard key={ticket.id} ticket={ticket} email={email} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

import { default as dayjs } from 'dayjs';

import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/components/ui/link';
import { paths } from '@/config/paths';
import { useConcert } from '@/features/concerts/api/get-concert';
import type { Ticket } from '@/shared/api/types.gen';
import { formatShowDate, formatUSD, TIER_LABELS } from '@/utils/format';

import { CancelTicketButton } from './cancel-ticket-button';

type TicketCardProps = {
  ticket: Ticket;
  email: string;
};

const ConcertName = ({ ticket }: { ticket: Ticket }) => {
  // Tickets normally carry the concert, so this only runs when one is missing.
  const concertQuery = useConcert({
    concertId: ticket.concertId,
    queryConfig: { enabled: !ticket.concert },
  });

  return <>{ticket.concert?.name ?? concertQuery.data?.name ?? 'Concert'}</>;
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
            <ConcertName ticket={ticket} />
          </h3>
          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
            {TIER_LABELS[ticket.tier]}
          </span>
          {isPast && (
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">
              Past
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-gray-700">
          {formatShowDate(ticket.date)}
        </p>
        <p className="mt-1 text-sm text-gray-600">
          {`Row ${ticket.seat?.row}, Seat ${ticket.seat?.col} · paid ${formatUSD(ticket.priceCents)}`}
        </p>
        <p className="mt-1 text-xs text-gray-500">
          {`Booked ${dayjs(ticket.createdAt).format('ddd, MMM D, YYYY · h:mm A')}`}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Link
          to={paths.concert.getHref(ticket.concertId)}
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          Concert
        </Link>
        <CancelTicketButton ticket={ticket} email={email} />
      </div>
    </article>
  );
};

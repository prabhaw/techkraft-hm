import type { Concert } from '@/shared/api/types.gen';
import { formatDate, formatUSD, SHOW_TIME, TIER_LABELS } from '@/utils/format';

import { TICKET_TIERS } from '../constants';

type ConcertInfoProps = {
  concert: Concert;
};

export const ConcertInfo = ({ concert }: ConcertInfoProps) => {
  const { seat, tickets } = concert._count;

  return (
    <div className="rounded-lg border bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-semibold text-gray-900">Details</h2>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
            concert.currentActive
              ? 'bg-green-100 text-green-800'
              : 'bg-gray-100 text-gray-600'
          }`}
        >
          {concert.currentActive ? 'Booking open' : 'Booking closed'}
        </span>
      </div>

      <dl className="mt-4 space-y-2 text-sm text-gray-600">
        <div className="flex justify-between gap-4">
          <dt>Starts</dt>
          <dd className="text-right">
            {concert.start
              ? `${formatDate(concert.start)} · ${SHOW_TIME}`
              : 'Not set'}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>Seats per show</dt>
          <dd>{seat}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>Tickets booked</dt>
          <dd>{tickets}</dd>
        </div>
      </dl>

      <h3 className="mt-5 text-sm font-semibold text-gray-900">Ticket tiers</h3>
      <ul className="mt-2 space-y-1 text-sm text-gray-600">
        {TICKET_TIERS.map((tier) => (
          <li key={tier.tier} className="flex justify-between gap-4">
            <span>{TIER_LABELS[tier.tier]}</span>
            <span className="font-medium text-gray-900">
              {formatUSD(tier.priceCents)}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-gray-500">
        All prices in US dollars. Row 1 is VIP, rows 2-4 are Front Row, and
        every row behind is General Admission.
      </p>
    </div>
  );
};

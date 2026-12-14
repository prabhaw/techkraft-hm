import * as React from 'react';

import type {
  Seat,
  TicketTier,
  TierAvailability,
} from '@/shared/api/types.gen';
import { cn } from '@/utils/cn';
import { TIER_LABELS, formatUSD } from '@/utils/format';

type SeatMapProps = {
  seats: Seat[];
  /** Per-tier availability for the chosen show. */
  tiers: TierAvailability[];
  /** Seats other users are holding right now (2-minute checkout holds). */
  heldSeatIds: string[];
  selectedSeatIds: string[];
  onToggle: (seatId: string) => void;
  /** The most seats that can be selected at once. */
  maxSeats: number;
};

const tierSectionStyles: Record<TicketTier, { header: string; seat: string }> =
  {
    VIP: {
      header: 'text-amber-700',
      seat: 'border-amber-400 bg-amber-50 text-amber-900 hover:border-amber-500 hover:bg-amber-100',
    },
    FRONT_ROW: {
      header: 'text-purple-700',
      seat: 'border-purple-400 bg-purple-50 text-purple-900 hover:border-purple-500 hover:bg-purple-100',
    },
    GA: {
      header: 'text-gray-600',
      seat: 'border-gray-300 bg-white text-gray-700 hover:border-blue-400 hover:bg-blue-50',
    },
  };

export const SeatMap = ({
  seats,
  tiers,
  heldSeatIds,
  selectedSeatIds,
  onToggle,
  maxSeats,
}: SeatMapProps) => {
  if (seats.length === 0) {
    return <p className="text-sm text-gray-600">This concert has no seats.</p>;
  }

  const rows = Math.max(...seats.map((seat) => seat.row));
  const columns = Math.max(...seats.map((seat) => seat.col));
  const aisleAfter = Math.ceil(columns / 2);
  const seatAt = new Map(
    seats.map((seat) => [`${seat.row}:${seat.col}`, seat] as const),
  );
  const selectedSeats = new Set(selectedSeatIds);
  const heldSeats = new Set(heldSeatIds);
  // Once the limit is reached the other seats wait until one is given up.
  const limitReached = selectedSeatIds.length >= maxSeats;

  const tierOfRow = (row: number): TicketTier =>
    seatAt.get(`${row}:1`)?.tier ?? 'GA';

  return (
    <div>
      <div
        aria-hidden="true"
        className="mx-auto mb-6 w-3/4 max-w-md rounded-t-full bg-gray-800 py-1.5 text-center text-xs font-medium uppercase tracking-widest text-white"
      >
        Stage
      </div>

      <div className="flex flex-col items-center gap-2">
        {Array.from({ length: rows }, (_, rowIndex) => {
          const row = rowIndex + 1;
          const rowTier = tierOfRow(row);
          const rowStyle = tierSectionStyles[rowTier];
          // A section header announces each tier block (row 1 is VIP, rows
          // 2-4 are Front Row, rows 5+ are General Admission).
          const tierAvailability = tiers.find((tier) => tier.tier === rowTier);
          const showHeader = row === 1 || rowTier !== tierOfRow(row - 1);

          return (
            <React.Fragment key={row}>
              {showHeader && (
                <p
                  className={`mt-3 flex items-center gap-2 self-stretch border-y border-gray-100 px-2 py-1 text-xs font-semibold uppercase tracking-wide ${rowStyle.header}`}
                >
                  <span>{TIER_LABELS[rowTier]}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {formatUSD(tierAvailability?.priceCents ?? 0)} each
                  </span>
                  {tierAvailability && (
                    <span className="ml-auto font-normal normal-case">
                      {`${tierAvailability.available} of ${tierAvailability.total} free`}
                    </span>
                  )}
                </p>
              )}

              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="w-4 text-right text-sm text-gray-500"
                >
                  {row}
                </span>
                {Array.from({ length: columns }, (_, columnIndex) => {
                  const column = columnIndex + 1;
                  const seat = seatAt.get(`${row}:${column}`);

                  if (!seat) {
                    return <span key={column} className="size-9 sm:size-10" />;
                  }

                  const booked = seat.booked === true;
                  // Another user's checkout hold: off limits unless this
                  // selection already contains it (then it is ours).
                  const held =
                    heldSeats.has(seat.id) && !selectedSeats.has(seat.id);
                  const selected = selectedSeats.has(seat.id) && !booked;
                  const atLimit = limitReached && !selected;

                  return (
                    <button
                      key={column}
                      type="button"
                      disabled={booked || held || atLimit}
                      aria-pressed={selected}
                      aria-label={`Row ${row}, seat ${column}, ${TIER_LABELS[rowTier]}${
                        booked
                          ? ', booked'
                          : held
                            ? ', held by another user'
                            : atLimit
                              ? ', limit reached'
                              : ''
                      }`}
                      title={`${TIER_LABELS[rowTier]} · ${formatUSD(seat.priceCents)}`}
                      onClick={() => onToggle(seat.id)}
                      className={cn(
                        'size-9 rounded-t-lg border text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 sm:size-10',
                        column === aisleAfter + 1 && 'ml-3',
                        booked
                          ? 'cursor-not-allowed border-gray-200 bg-gray-200 text-gray-400'
                          : held
                            ? 'cursor-not-allowed border-orange-200 bg-orange-100 text-orange-400'
                            : atLimit
                              ? 'cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400'
                              : selected
                                ? 'border-blue-700 bg-blue-600 text-white'
                                : rowStyle.seat,
                      )}
                    >
                      {column}
                    </button>
                  );
                })}
              </div>
            </React.Fragment>
          );
        })}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-gray-600">
        <span className="flex items-center gap-2">
          <span className="size-4 rounded-t border border-gray-300 bg-white" />
          Available
        </span>
        <span className="flex items-center gap-2">
          <span className="size-4 rounded-t border border-blue-700 bg-blue-600" />
          Selected
        </span>
        <span className="flex items-center gap-2">
          <span className="size-4 rounded-t border border-orange-200 bg-orange-100" />
          On hold
        </span>
        <span className="flex items-center gap-2">
          <span className="size-4 rounded-t border border-gray-200 bg-gray-200" />
          Booked
        </span>
        <span className="font-medium text-gray-700">
          {`${selectedSeatIds.length} of ${maxSeats} selected`}
        </span>
      </div>

      {limitReached && (
        <p className="mt-3 text-center text-sm text-gray-600">
          {`You can book up to ${maxSeats} seats at once. Deselect a seat to pick a different one.`}
        </p>
      )}
    </div>
  );
};

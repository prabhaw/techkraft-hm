import type { Seat } from '@/shared/api/types.gen';
import { cn } from '@/utils/cn';

type SeatMapProps = {
  seats: Seat[];
  selectedSeatIds: string[];
  onToggle: (seatId: string) => void;
  /** The most seats that can be selected at once. */
  maxSeats: number;
};

export const SeatMap = ({
  seats,
  selectedSeatIds,
  onToggle,
  maxSeats,
}: SeatMapProps) => {
  if (seats.length === 0) {
    return <p className="text-sm text-gray-600">This movie has no seats.</p>;
  }

  const rows = Math.max(...seats.map((seat) => seat.row));
  const columns = Math.max(...seats.map((seat) => seat.col));
  const aisleAfter = Math.ceil(columns / 2);
  const seatAt = new Map(
    seats.map((seat) => [`${seat.row}:${seat.col}`, seat] as const),
  );
  const available = seats.filter((seat) => seat.booked !== true).length;
  const selectedSeats = new Set(selectedSeatIds);
  // Once the limit is reached the other seats wait until one is given up.
  const limitReached = selectedSeatIds.length >= maxSeats;

  return (
    <div>
      <div
        aria-hidden="true"
        className="mx-auto mb-6 w-3/4 max-w-md rounded-t-full bg-gray-800 py-1.5 text-center text-xs font-medium uppercase tracking-widest text-white"
      >
        Screen
      </div>

      <div className="flex flex-col items-center gap-2">
        {Array.from({ length: rows }, (_, rowIndex) => {
          const row = rowIndex + 1;

          return (
            <div key={row} className="flex items-center gap-2">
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
                // A seat that has just been booked is no longer the choice.
                const selected = selectedSeats.has(seat.id) && !booked;
                const atLimit = limitReached && !selected;

                return (
                  <button
                    key={column}
                    type="button"
                    disabled={booked || atLimit}
                    aria-pressed={selected}
                    aria-label={`Row ${row}, seat ${column}${
                      booked ? ', booked' : atLimit ? ', limit reached' : ''
                    }`}
                    onClick={() => onToggle(seat.id)}
                    className={cn(
                      'size-9 rounded-t-lg border text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 sm:size-10',
                      column === aisleAfter + 1 && 'ml-3',
                      booked
                        ? 'cursor-not-allowed border-gray-200 bg-gray-200 text-gray-400'
                        : atLimit
                          ? 'cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400'
                          : selected
                            ? 'border-blue-700 bg-blue-600 text-white'
                            : 'border-gray-300 bg-white text-gray-700 hover:border-blue-400 hover:bg-blue-50',
                    )}
                  >
                    {column}
                  </button>
                );
              })}
            </div>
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
          <span className="size-4 rounded-t border border-gray-200 bg-gray-200" />
          Booked
        </span>
        <span className="font-medium text-gray-700">
          {`${available} of ${seats.length} free`}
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

import { default as dayjs } from 'dayjs';
import * as React from 'react';

import { cn } from '@/utils/cn';
import { SHOW_TIME } from '@/utils/format';

const DAYS_AHEAD = 7;

/** Every concert has one show per day, and it always starts at 8 PM. */
const SHOW_HOUR = 20;

type ShowDatePickerProps = {
  /** The chosen show as an ISO string, or '' while none is chosen. */
  value: string;
  onChange: (isoDate: string) => void;
};

const toShowtime = (day: dayjs.Dayjs) =>
  day.hour(SHOW_HOUR).minute(0).second(0).millisecond(0).toDate().toISOString();

const dayLabel = (day: dayjs.Dayjs, index: number) => {
  if (index === 0) return 'Today';
  if (index === 1) return 'Tomorrow';

  return day.format('ddd D MMM');
};

/**
 * Picks the day of the show. The time is fixed — every show starts at 8 PM —
 * so the chosen value is the exact datetime sent when loading the seats,
 * holding them and booking.
 */
export const ShowDatePicker = ({ value, onChange }: ShowDatePickerProps) => {
  const dayLabelId = React.useId();

  const now = dayjs();
  const today = now.startOf('day');
  const days = Array.from({ length: DAYS_AHEAD }, (_, index) =>
    today.add(index, 'day'),
  );
  const selectedDay = value ? dayjs(value).startOf('day') : null;

  return (
    <div className="space-y-4">
      <div>
        <p id={dayLabelId} className="mb-2 text-sm font-medium text-gray-700">
          Day
        </p>
        <div
          role="group"
          aria-labelledby={dayLabelId}
          className="flex flex-wrap gap-2"
        >
          {days.map((day, index) => {
            const isSelected = selectedDay?.isSame(day, 'day') ?? false;

            return (
              <button
                key={day.format('YYYY-MM-DD')}
                type="button"
                aria-pressed={isSelected}
                title={day.format('dddd, MMMM D')}
                onClick={() => onChange(toShowtime(day))}
                className={cn(
                  'rounded-md border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1',
                  isSelected
                    ? 'border-blue-700 bg-blue-600 text-white'
                    : 'border-gray-300 bg-white text-gray-700 hover:border-blue-400 hover:bg-blue-50',
                )}
              >
                {dayLabel(day, index)}
              </button>
            );
          })}
        </div>
      </div>

      {selectedDay && (
        <p className="text-sm text-gray-600">
          {`Doors open at ${SHOW_TIME} — every show starts at the same time, so only the day is chosen.`}
        </p>
      )}
    </div>
  );
};

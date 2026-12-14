import { default as dayjs } from 'dayjs';
import * as React from 'react';

import { cn } from '@/utils/cn';

const DAYS_AHEAD = 7;
/** Start times of the daily shows, as hours in the viewer's time zone. */
const SHOW_HOURS = [12, 15, 18, 21];

type ShowtimePickerProps = {
  /** The chosen showtime as an ISO string, or '' while none is chosen. */
  value: string;
  onChange: (isoDate: string) => void;
};

const toShowtime = (day: dayjs.Dayjs, hour: number) =>
  day.hour(hour).minute(0).second(0).millisecond(0).toDate().toISOString();

const dayLabel = (day: dayjs.Dayjs, index: number) => {
  if (index === 0) return 'Today';
  if (index === 1) return 'Tomorrow';

  return day.format('ddd D MMM');
};

/**
 * Picks one of the next week's daily shows. Each show is its own showtime for
 * the API, so the chosen value is the exact date sent when loading the seats
 * and when booking.
 */
export const ShowtimePicker = ({ value, onChange }: ShowtimePickerProps) => {
  const dayLabelId = React.useId();
  const timeLabelId = React.useId();
  // A day is picked before a time is, so it is remembered while the showtime
  // is still empty.
  const [pickedDay, setPickedDay] = React.useState<dayjs.Dayjs | null>(null);

  const now = dayjs();
  const today = now.startOf('day');
  const days = Array.from({ length: DAYS_AHEAD }, (_, index) =>
    today.add(index, 'day'),
  );
  const selectedDay = value ? dayjs(value).startOf('day') : pickedDay;
  const selectedHour = value ? dayjs(value).hour() : undefined;

  const pickDay = (day: dayjs.Dayjs) => {
    setPickedDay(day);

    // Keep the time of day when it is still to come on the new day.
    onChange(
      selectedHour !== undefined && day.hour(selectedHour).isAfter(now)
        ? toShowtime(day, selectedHour)
        : '',
    );
  };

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
                onClick={() => pickDay(day)}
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
        <div>
          <p
            id={timeLabelId}
            className="mb-2 text-sm font-medium text-gray-700"
          >
            Time
          </p>
          <div
            role="group"
            aria-labelledby={timeLabelId}
            className="flex flex-wrap gap-2"
          >
            {SHOW_HOURS.map((hour) => {
              const showtime = selectedDay.hour(hour);
              const isPast = !showtime.isAfter(now);
              const isSelected = selectedHour === hour;

              return (
                <button
                  key={hour}
                  type="button"
                  disabled={isPast}
                  aria-pressed={isSelected}
                  onClick={() => onChange(toShowtime(selectedDay, hour))}
                  className={cn(
                    'rounded-md border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1',
                    isPast
                      ? 'cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400'
                      : isSelected
                        ? 'border-blue-700 bg-blue-600 text-white'
                        : 'border-gray-300 bg-white text-gray-700 hover:border-blue-400 hover:bg-blue-50',
                  )}
                >
                  {showtime.format('h:mm A')}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

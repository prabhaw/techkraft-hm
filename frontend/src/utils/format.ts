import { default as dayjs } from 'dayjs';
import utc from 'dayjs/plugin/utc';

dayjs.extend(utc);

/**
 * A date and time in the viewer's time zone, e.g. "Fri, Dec 18, 2026 · 6:00 PM".
 */
export const formatDateTime = (date: string | number | Date) =>
  dayjs(date).format('ddd, MMM D, YYYY · h:mm A');

/**
 * A calendar date as the API stores it (UTC), e.g. "Dec 20, 2026". Using UTC
 * keeps a release date from shifting a day for viewers behind Greenwich.
 */
export const formatDate = (date: string | number | Date) =>
  dayjs.utc(date).format('MMM D, YYYY');

export const formatSeat = (
  seat: { row: number; col: number } | null | undefined,
) => (seat ? `Row ${seat.row}, Seat ${seat.col}` : 'Seat');

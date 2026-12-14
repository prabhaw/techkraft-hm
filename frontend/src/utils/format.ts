import { default as dayjs } from 'dayjs';
import utc from 'dayjs/plugin/utc';

dayjs.extend(utc);

/**
 * A date and time in the viewer's time zone, e.g. "Fri, Dec 18, 2026 · 6:00 PM".
 */
export const formatDateTime = (date: string | number | Date) =>
  dayjs(date).format('ddd, MMM D, YYYY · h:mm A');

/**
 * A calendar date as the API stores it (UTC), e.g. "Dec 20, 2027". Using UTC
 * keeps a concert date from shifting a day for viewers behind Greenwich.
 */
export const formatDate = (date: string | number | Date) =>
  dayjs.utc(date).format('MMM D, YYYY');

/** Every show starts at 8 PM — there is nothing else to choose. */
export const SHOW_TIME = '8:00 PM';

/**
 * A show date with the fixed start time, e.g. "Fri, Jan 1, 2027 · 8:00 PM".
 * The API always pins the show to 8 PM of the chosen date.
 */
export const formatShowDate = (date: string | number | Date) =>
  `${dayjs(date).format('ddd, MMM D, YYYY')} · ${SHOW_TIME}`;

/**
 * A price in US dollars from integer cents — the only currency the API uses,
 * no matter where the buyer is. e.g. 10000 -> "$100.00".
 */
export const formatUSD = (cents: number) =>
  (cents / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
  });

/** Tier names as the UI shows them. */
export const TIER_LABELS: Record<string, string> = {
  VIP: 'VIP',
  FRONT_ROW: 'Front Row',
  GA: 'GA',
};

export const formatSeat = (
  seat: { row: number; col: number } | null | undefined,
) => (seat ? `Row ${seat.row}, Seat ${seat.col}` : 'Seat');

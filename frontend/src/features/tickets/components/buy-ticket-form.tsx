import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Wallet } from 'lucide-react';
import * as React from 'react';
import { FormProvider, useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { ApiErrorMessage, Error, Input } from '@/components/ui/form';
import { Link } from '@/components/ui/link';
import { Spinner } from '@/components/ui/spinner';
import { paths } from '@/config/paths';
import { useConcertSeats } from '@/features/concerts/api/get-concert-seats';
import { SeatMap } from '@/features/concerts/components/seat-map';
import { ShowDatePicker } from '@/features/concerts/components/show-date-picker';
import { ApiError, toApiError } from '@/lib/api-error';
import { emailSchema } from '@/lib/schemas';
import { getUserProfile } from '@/shared/api/sdk.gen';
import type { Concert, Ticket } from '@/shared/api/types.gen';
import { formatShowDate, formatUSD, TIER_LABELS } from '@/utils/format';

import {
  bookTicketInputSchema,
  BookTicketInput,
  MAX_SEATS_PER_BOOKING,
  useBookSeats,
} from '../api/book-ticket';
import { SeatHold, useHoldSeats, useReleaseSeatHolds } from '../api/hold-seats';

import { SeatHoldTimer } from './seat-hold-timer';

type BuyTicketFormProps = {
  concert: Concert;
  /** Filled in when the visitor is signed in. */
  defaultEmail?: string;
};

type Booking = {
  tickets: Ticket[];
  email: string;
};

/** Small pause so quick seat toggling is one hold call, not a burst. */
const HOLD_DEBOUNCE_MS = 300;

export const BuyTicketForm = ({
  concert,
  defaultEmail = '',
}: BuyTicketFormProps) => {
  const form = useForm<BookTicketInput>({
    resolver: zodResolver(bookTicketInputSchema),
    defaultValues: { email: defaultEmail, date: '', seatIds: [] },
  });
  const [booking, setBooking] = React.useState<Booking | null>(null);
  // The hold the API granted for the current selection, if any.
  const [hold, setHold] = React.useState<SeatHold | null>(null);

  const bookSeats = useBookSeats({
    mutationConfig: {
      onSuccess: (tickets, variables) => {
        setBooking({
          tickets,
          email: variables.email,
        });
        setHold(null);
      },
    },
  });
  const holdSeats = useHoldSeats({ concertId: concert.id });
  const releaseHolds = useReleaseSeatHolds({ concertId: concert.id });

  const { errors } = form.formState;
  const email = form.watch('email');
  const showDate = form.watch('date');
  const seatIds = form.watch('seatIds');
  const seatsQuery = useConcertSeats({
    concertId: concert.id,
    date: showDate || undefined,
  });

  const emailIsValid = emailSchema.safeParse(email).success;
  // The wallet that will be charged — whoever the typed email belongs to.
  const walletQuery = useQuery({
    queryKey: ['user-wallet', email],
    queryFn: async () => {
      const { data, error, response } = await getUserProfile({
        query: { email },
      });
      if (!data?.data) {
        throw toApiError(error, response, 'Could not load the profile');
      }
      return data.data;
    },
    enabled: emailIsValid,
    retry: false,
  });
  const walletBalanceCents = walletQuery.data?.walletBalance;
  const isRegistered = emailIsValid && walletQuery.isSuccess;

  // Signing in happens in the header, so the email can arrive after this page
  // has loaded.
  React.useEffect(() => {
    if (defaultEmail) {
      form.setValue('email', defaultEmail);
    }
  }, [defaultEmail, form]);

  // Seats that were taken (or grabbed with someone else's hold) meanwhile
  // are no longer the choice.
  React.useEffect(() => {
    const seatCatalog = seatsQuery.data;

    if (!seatCatalog || seatIds.length === 0) {
      return;
    }

    const ours = new Set(hold?.seatIds ?? []);
    const free = new Set(
      seatCatalog.seats
        .filter(
          (seat) =>
            seat.booked !== true &&
            // A held seat is only unavailable when someone else holds it.
            !(seatCatalog.heldSeatIds?.includes(seat.id) && !ours.has(seat.id)),
        )
        .map((seat) => seat.id),
    );
    const stillFree = seatIds.filter((id) => free.has(id));

    if (stillFree.length !== seatIds.length) {
      form.setValue('seatIds', stillFree);
    }
  }, [seatIds, seatsQuery.data, hold, form]);

  // Keep the API's seat holds in step with the selection: the full current
  // selection is re-held (which refreshes the timer), and an emptied
  // selection releases what was held.
  const seatIdsKey = seatIds.join(',');
  React.useEffect(() => {
    if (!showDate) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (seatIds.length === 0) {
        setHold(null);
        return;
      }

      // Without a registered user there is no one to hold for — the booking
      // itself will say the same thing more loudly.
      if (!emailIsValid) {
        return;
      }

      holdSeats.mutate(
        { email, concertId: concert.id, seatIds, date: showDate },
        {
          onSuccess: (seatHold) => {
            setHold(seatHold);
          },
          onError: () => {
            setHold(null);
          },
        },
      );
    }, HOLD_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seatIdsKey, showDate, email, concert.id]);

  // Changing the show day abandons the previous selection, so its holds are
  // released instead of lingering for the rest of their TTL.
  const previousShowDate = React.useRef(showDate);
  React.useEffect(() => {
    const previous = previousShowDate.current;
    previousShowDate.current = showDate;

    if (previous && previous !== showDate && hold) {
      releaseHolds.mutate({
        email,
        concertId: concert.id,
        seatIds: hold.seatIds,
        date: previous,
      });
      setHold(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showDate]);

  const pickShowDate = (date: string) => {
    form.setValue('date', date);
    form.setValue('seatIds', []);
  };

  const toggleSeat = (seatId: string) => {
    form.setValue(
      'seatIds',
      seatIds.includes(seatId)
        ? seatIds.filter((id) => id !== seatId)
        : [...seatIds, seatId],
    );
  };

  const onHoldExpire = React.useCallback(() => {
    form.setValue('seatIds', []);
    setHold(null);
  }, [form]);

  const onSubmit = (values: BookTicketInput) => {
    setBooking(null);
    bookSeats.mutate({ ...values, concertId: concert.id });
  };

  // What the selection costs, from the catalogue the seats query loaded.
  const selectedSeats = (seatsQuery.data?.seats ?? []).filter((seat) =>
    seatIds.includes(seat.id),
  );
  const totalCents = selectedSeats.reduce(
    (sum, seat) => sum + seat.priceCents,
    0,
  );
  const walletIsShort =
    walletBalanceCents !== undefined && totalCents > walletBalanceCents;

  const userNotFound =
    bookSeats.error instanceof ApiError && bookSeats.error.status === 404;
  const paymentRefused =
    bookSeats.error instanceof ApiError && bookSeats.error.status === 402;

  const bookingTotalCents =
    booking?.tickets.reduce((sum, ticket) => sum + ticket.priceCents, 0) ?? 0;

  return (
    <FormProvider {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-6"
        noValidate
      >
        <div>
          <Input
            type="email"
            label="Email address"
            autoComplete="email"
            placeholder="you@example.com"
            error={errors.email}
            registration={form.register('email', {
              onChange: () => {
                bookSeats.reset();
                setHold(null);
              },
            })}
          />
          <p className="mt-1 text-sm text-gray-500">
            Your tickets are tied to this email, so use the one you registered
            with. No sign-in needed.
          </p>
          {isRegistered && walletBalanceCents !== undefined && (
            <p className="mt-2 inline-flex items-center gap-2 rounded-md bg-blue-50 px-3 py-1.5 text-sm font-medium text-blue-900">
              <Wallet className="size-4 text-blue-700" aria-hidden="true" />
              {`Wallet balance: ${formatUSD(walletBalanceCents)} USD — the total is charged when you book.`}
            </p>
          )}
        </div>

        <div>
          <ShowDatePicker value={showDate} onChange={pickShowDate} />
          <Error errorMessage={errors.date?.message} />
        </div>

        {showDate && (
          <div className="space-y-3">
            <p className="text-sm font-medium text-gray-700">Seats</p>
            {seatsQuery.isLoading && (
              <div className="flex justify-center py-6">
                <Spinner />
              </div>
            )}
            {seatsQuery.isError && (
              <Error errorMessage={seatsQuery.error.message} />
            )}
            {seatsQuery.data && (
              <SeatMap
                seats={seatsQuery.data.seats}
                tiers={seatsQuery.data.tiers}
                heldSeatIds={seatsQuery.data.heldSeatIds ?? []}
                selectedSeatIds={seatIds}
                onToggle={toggleSeat}
                maxSeats={MAX_SEATS_PER_BOOKING}
              />
            )}
            <Error errorMessage={errors.seatIds?.message} />

            {seatIds.length > 0 && (
              <div className="space-y-2 rounded-lg border border-gray-100 bg-gray-50 p-4">
                <div className="flex items-center justify-between text-sm text-gray-700">
                  <span className="font-medium">
                    {seatIds.length === 1
                      ? '1 seat'
                      : `${seatIds.length} seats`}
                  </span>
                  <span className="text-xs text-gray-500">
                    {selectedSeats
                      .map((seat) => TIER_LABELS[seat.tier])
                      .join(' · ')}
                  </span>
                  <span className="font-semibold text-gray-900">
                    Total {formatUSD(totalCents)}
                  </span>
                </div>
                {hold && (
                  <SeatHoldTimer
                    expiresAt={hold.expiresAt}
                    onExpire={onHoldExpire}
                  />
                )}
                {holdSeats.isError && (
                  <p className="text-sm text-orange-600">
                    One of the seats could not be held — it may have been picked
                    up by someone else. Your selection keeps only the seats that
                    are still free.
                  </p>
                )}
                {walletIsShort && (
                  <p className="text-sm text-orange-600">
                    {`This selection costs ${formatUSD(totalCents)} but the wallet holds ${formatUSD(walletBalanceCents ?? 0)} — top up before booking.`}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <Button
          type="submit"
          isLoading={bookSeats.isPending}
          disabled={bookSeats.isPending}
          className="w-full sm:w-auto"
        >
          {seatIds.length === 0
            ? 'Book seats'
            : seatIds.length > 1
              ? `Book ${seatIds.length} seats · ${formatUSD(totalCents)}`
              : `Book seat · ${formatUSD(totalCents)}`}
        </Button>

        {/* Right below the button, so the result is in view after booking. */}
        {booking && (
          <div
            role="status"
            className="rounded-lg border border-green-200 bg-green-50 p-4"
          >
            <p className="font-semibold text-green-900">
              {booking.tickets.length === 1
                ? 'Seat booked'
                : `${booking.tickets.length} seats booked`}
            </p>
            <p className="mt-1 text-sm text-green-800">
              {`${concert.name} · ${formatShowDate(booking.tickets[0].date)}`}
            </p>
            <ul className="mt-1 text-sm text-green-800">
              {booking.tickets.map((ticket) => (
                <li key={ticket.id}>
                  {`${TIER_LABELS[ticket.tier]} · Row ${ticket.seat?.row}, Seat ${ticket.seat?.col} · ${formatUSD(ticket.priceCents)}`}
                </li>
              ))}
            </ul>
            <p className="mt-1 text-sm font-medium text-green-900">
              {`Charged ${formatUSD(bookingTotalCents)} to ${booking.email}`}
            </p>
            <Link
              to={paths.tickets.getHref(booking.email)}
              className="mt-2 inline-block text-sm font-medium text-green-900 underline"
            >
              View my tickets
            </Link>
          </div>
        )}

        <ApiErrorMessage error={bookSeats.error} />
        {paymentRefused && (
          <p className="text-sm text-orange-600">
            The wallet behind this email cannot cover the total. Cancel tickets
            you no longer need — the refund goes straight back to the wallet.
          </p>
        )}
        {userNotFound && (
          <p className="text-sm text-gray-600">
            <Link
              to={paths.auth.register.getHref(
                paths.concert.getHref(concert.id),
                email,
              )}
              className="font-medium text-blue-600 hover:underline"
            >
              Register with this email
            </Link>{' '}
            and you can book straight away.
          </p>
        )}
      </form>
    </FormProvider>
  );
};

import { zodResolver } from '@hookform/resolvers/zod';
import * as React from 'react';
import { FormProvider, useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { ApiErrorMessage, Error, Input } from '@/components/ui/form';
import { Link } from '@/components/ui/link';
import { Spinner } from '@/components/ui/spinner';
import { paths } from '@/config/paths';
import { useMovieSeats } from '@/features/movies/api/get-movie-seats';
import { SeatMap } from '@/features/movies/components/seat-map';
import { ShowtimePicker } from '@/features/movies/components/showtime-picker';
import { ApiError } from '@/lib/api-error';
import type { Movie, Ticket } from '@/shared/api/types.gen';
import { formatDateTime, formatSeat } from '@/utils/format';

import {
  bookTicketInputSchema,
  BookTicketInput,
  MAX_SEATS_PER_BOOKING,
  useBookSeats,
} from '../api/book-ticket';

type BuyTicketFormProps = {
  movie: Movie;
  /** Filled in when the visitor is signed in. */
  defaultEmail?: string;
};

type Booking = {
  tickets: Ticket[];
  email: string;
};

export const BuyTicketForm = ({
  movie,
  defaultEmail = '',
}: BuyTicketFormProps) => {
  const form = useForm<BookTicketInput>({
    resolver: zodResolver(bookTicketInputSchema),
    defaultValues: { email: defaultEmail, date: '', seatIds: [] },
  });
  const [booking, setBooking] = React.useState<Booking | null>(null);

  const bookSeats = useBookSeats({
    mutationConfig: {
      onSuccess: (tickets, variables) => {
        setBooking({ tickets, email: variables.email });
      },
    },
  });

  const { errors } = form.formState;
  const email = form.watch('email');
  const showtime = form.watch('date');
  const seatIds = form.watch('seatIds');
  const seatsQuery = useMovieSeats({
    movieId: movie.id,
    date: showtime || undefined,
  });

  // Signing in happens in the header, so the email can arrive after this page
  // has loaded.
  React.useEffect(() => {
    if (defaultEmail) {
      form.setValue('email', defaultEmail);
    }
  }, [defaultEmail, form]);

  // Seats that were taken by someone else, or the ones just booked, are no
  // longer the choice.
  React.useEffect(() => {
    const seats = seatsQuery.data;

    if (!seats || seatIds.length === 0) {
      return;
    }

    const free = new Set(
      seats.filter((seat) => seat.booked !== true).map((seat) => seat.id),
    );
    const stillFree = seatIds.filter((id) => free.has(id));

    if (stillFree.length !== seatIds.length) {
      form.setValue('seatIds', stillFree);
    }
  }, [seatIds, seatsQuery.data, form]);

  const pickShowtime = (date: string) => {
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

  const onSubmit = (values: BookTicketInput) => {
    setBooking(null);
    bookSeats.mutate({ ...values, movieId: movie.id });
  };

  const userNotFound =
    bookSeats.error instanceof ApiError && bookSeats.error.status === 404;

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
              onChange: () => bookSeats.reset(),
            })}
          />
          <p className="mt-1 text-sm text-gray-500">
            Your tickets are tied to this email, so use the one you registered
            with. No sign-in needed.
          </p>
        </div>

        <div>
          <ShowtimePicker value={showtime} onChange={pickShowtime} />
          <Error errorMessage={errors.date?.message} />
        </div>

        {showtime && (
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
                seats={seatsQuery.data}
                selectedSeatIds={seatIds}
                onToggle={toggleSeat}
                maxSeats={MAX_SEATS_PER_BOOKING}
              />
            )}
            <Error errorMessage={errors.seatIds?.message} />
          </div>
        )}

        <Button
          type="submit"
          isLoading={bookSeats.isPending}
          disabled={bookSeats.isPending}
          className="w-full sm:w-auto"
        >
          {seatIds.length > 1 ? `Book ${seatIds.length} seats` : 'Book seat'}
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
              {`${movie.name} · ${formatDateTime(booking.tickets[0].date)}`}
            </p>
            <ul className="mt-1 text-sm text-green-800">
              {booking.tickets.map((ticket) => (
                <li key={ticket.id}>{formatSeat(ticket.seat)}</li>
              ))}
            </ul>
            <Link
              to={paths.tickets.getHref(booking.email)}
              className="mt-2 inline-block text-sm font-medium text-green-900 underline"
            >
              View my tickets
            </Link>
          </div>
        )}

        <ApiErrorMessage error={bookSeats.error} />
        {userNotFound && (
          <p className="text-sm text-gray-600">
            <Link
              to={paths.auth.register.getHref(
                paths.movie.getHref(movie.id),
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

import { useParams } from 'react-router';

import { AppLayout, ContentLayout } from '@/components/layouts';
import { Button } from '@/components/ui/button';
import { Link } from '@/components/ui/link';
import { Spinner } from '@/components/ui/spinner';
import { paths } from '@/config/paths';
import { useMovie } from '@/features/movies/api/get-movie';
import { MovieInfo } from '@/features/movies/components/movie-info';
import { BuyTicketForm } from '@/features/tickets/components/buy-ticket-form';
import { ApiError } from '@/lib/api-error';
import { useUser } from '@/lib/auth';

const MovieRoute = () => {
  const { movieId } = useParams<{ movieId: string }>();
  const user = useUser();
  const movieQuery = useMovie({ movieId: movieId ?? '' });

  if (movieQuery.isLoading) {
    return (
      <AppLayout>
        <div className="flex h-48 w-full items-center justify-center">
          <Spinner size="lg" />
        </div>
      </AppLayout>
    );
  }

  const movie = movieQuery.data;

  if (!movie) {
    const notFound =
      movieQuery.error instanceof ApiError && movieQuery.error.status === 404;

    return (
      <AppLayout>
        <ContentLayout title={notFound ? 'Movie not found' : 'Movie'}>
          <p className="text-gray-600">
            {movieQuery.error?.message ?? 'This movie could not be loaded.'}
          </p>
          <div className="mt-4 flex gap-3">
            <Link to={paths.home.getHref()}>Back to movies</Link>
            {!notFound && (
              <Button variant="outline" onClick={() => movieQuery.refetch()}>
                Try again
              </Button>
            )}
          </div>
        </ContentLayout>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <ContentLayout
        title={movie.name}
        description={
          movie.currentActive
            ? 'Choose a showtime and your seats. No sign-in needed, just your email.'
            : 'Booking is closed for this movie.'
        }
      >
        <div className="grid gap-8 lg:grid-cols-3">
          <aside className="lg:col-span-1">
            <MovieInfo movie={movie} />
          </aside>

          <section className="lg:col-span-2" aria-labelledby="booking-heading">
            <h2
              id="booking-heading"
              className="text-lg font-semibold text-gray-900"
            >
              Book seats
            </h2>
            <div className="mt-4 rounded-lg border bg-white p-4 shadow-sm sm:p-6">
              {movie.currentActive ? (
                <BuyTicketForm movie={movie} defaultEmail={user.data?.email} />
              ) : (
                <p className="text-gray-600">
                  Booking is closed for this movie.
                </p>
              )}
            </div>
          </section>
        </div>
      </ContentLayout>
    </AppLayout>
  );
};

export default MovieRoute;

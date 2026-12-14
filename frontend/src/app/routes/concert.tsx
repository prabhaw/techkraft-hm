import { useParams } from 'react-router';

import { AppLayout, ContentLayout } from '@/components/layouts';
import { Button } from '@/components/ui/button';
import { Link } from '@/components/ui/link';
import { Spinner } from '@/components/ui/spinner';
import { paths } from '@/config/paths';
import { useConcert } from '@/features/concerts/api/get-concert';
import { ConcertInfo } from '@/features/concerts/components/concert-info';
import { BuyTicketForm } from '@/features/tickets/components/buy-ticket-form';
import { ApiError } from '@/lib/api-error';
import { useUser } from '@/lib/auth';

const ConcertRoute = () => {
  const { concertId } = useParams<{ concertId: string }>();
  const user = useUser();
  const concertQuery = useConcert({ concertId: concertId ?? '' });

  if (concertQuery.isLoading) {
    return (
      <AppLayout>
        <div className="flex h-48 w-full items-center justify-center">
          <Spinner size="lg" />
        </div>
      </AppLayout>
    );
  }

  const concert = concertQuery.data;

  if (!concert) {
    const notFound =
      concertQuery.error instanceof ApiError &&
      concertQuery.error.status === 404;

    return (
      <AppLayout>
        <ContentLayout title={notFound ? 'Concert not found' : 'Concert'}>
          <p className="text-gray-600">
            {concertQuery.error?.message ?? 'This concert could not be loaded.'}
          </p>
          <div className="mt-4 flex gap-3">
            <Link to={paths.home.getHref()}>Back to concerts</Link>
            {!notFound && (
              <Button variant="outline" onClick={() => concertQuery.refetch()}>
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
        title={concert.name}
        description={
          concert.currentActive
            ? 'Pick a day and your seats — every show starts at 8 PM. No sign-in needed, just your email.'
            : 'Booking is closed for this concert.'
        }
      >
        <div className="grid gap-8 lg:grid-cols-3">
          <aside className="lg:col-span-1">
            <ConcertInfo concert={concert} />
          </aside>

          <section className="lg:col-span-2" aria-labelledby="booking-heading">
            <h2
              id="booking-heading"
              className="text-lg font-semibold text-gray-900"
            >
              Book seats
            </h2>
            <div className="mt-4 rounded-lg border bg-white p-4 shadow-sm sm:p-6">
              {concert.currentActive ? (
                <BuyTicketForm
                  concert={concert}
                  defaultEmail={user.data?.email}
                />
              ) : (
                <p className="text-gray-600">
                  Booking is closed for this concert.
                </p>
              )}
            </div>
          </section>
        </div>
      </ContentLayout>
    </AppLayout>
  );
};

export default ConcertRoute;

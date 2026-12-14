import { useSearchParams } from 'react-router';

import { AppLayout, ContentLayout } from '@/components/layouts';
import { TicketsEmailForm } from '@/features/tickets/components/tickets-email-form';
import { TicketsList } from '@/features/tickets/components/tickets-list';
import { useUser } from '@/lib/auth';

const TicketsRoute = () => {
  const user = useUser();
  const [searchParams, setSearchParams] = useSearchParams();
  // A signed-in visitor starts on their own tickets; anyone else types an email.
  const email = searchParams.get('email')?.trim() || user.data?.email || '';

  return (
    <AppLayout>
      <ContentLayout
        title="My tickets"
        description="Tickets are tied to the email they were booked with."
      >
        <TicketsEmailForm
          key={email}
          email={email}
          onSubmit={(nextEmail) => setSearchParams({ email: nextEmail })}
        />

        <div className="mt-8">
          {email ? (
            <TicketsList email={email} />
          ) : (
            <p className="text-gray-500">
              Enter your email to see the tickets you booked.
            </p>
          )}
        </div>
      </ContentLayout>
    </AppLayout>
  );
};

export default TicketsRoute;

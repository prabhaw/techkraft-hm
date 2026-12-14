import { AppLayout, ContentLayout } from '@/components/layouts';
import { ConcertsList } from '@/features/concerts/components/concerts-list';

const LandingRoute = () => {
  return (
    <AppLayout>
      <ContentLayout
        title="Concerts"
        description="Pick a concert, choose a day and book your seats — every show starts at 8 PM."
      >
        <ConcertsList />
      </ContentLayout>
    </AppLayout>
  );
};

export default LandingRoute;

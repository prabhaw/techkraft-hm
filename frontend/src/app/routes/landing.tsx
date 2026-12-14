import { AppLayout, ContentLayout } from '@/components/layouts';
import { MoviesList } from '@/features/movies/components/movies-list';

const LandingRoute = () => {
  return (
    <AppLayout>
      <ContentLayout
        title="Movies"
        description="Pick a movie, choose a showtime and book your seat."
      >
        <MoviesList />
      </ContentLayout>
    </AppLayout>
  );
};

export default LandingRoute;

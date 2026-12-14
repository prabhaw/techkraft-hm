import { queryOptions, useQuery } from '@tanstack/react-query';

import { toApiError } from '@/lib/api-error';
import { QueryConfig } from '@/lib/react-query';
import { listMovieSeats } from '@/shared/api/sdk.gen';
import type { Seat } from '@/shared/api/types.gen';

type MovieSeatsArgs = {
  movieId: string;
  /** The showtime in the API's date format. */
  date: string;
};

export const getMovieSeats = async ({
  movieId,
  date,
}: MovieSeatsArgs): Promise<Seat[]> => {
  const { data, error, response } = await listMovieSeats({
    path: { id: movieId },
    query: { date },
  });

  if (!data?.data) {
    throw toApiError(error, response, 'Could not load the seats');
  }

  return data.data;
};

export const getMovieSeatsQueryOptions = ({
  movieId,
  date,
}: MovieSeatsArgs) => {
  return queryOptions({
    queryKey: ['movie-seats', movieId, date],
    queryFn: () => getMovieSeats({ movieId, date }),
  });
};

type UseMovieSeatsOptions = {
  movieId: string;
  /** Without a showtime nothing is requested. */
  date?: string;
  queryConfig?: QueryConfig<typeof getMovieSeatsQueryOptions>;
};

export const useMovieSeats = ({
  movieId,
  date,
  queryConfig,
}: UseMovieSeatsOptions) => {
  return useQuery({
    ...getMovieSeatsQueryOptions({ movieId, date: date ?? '' }),
    enabled: date !== undefined,
    ...queryConfig,
  });
};

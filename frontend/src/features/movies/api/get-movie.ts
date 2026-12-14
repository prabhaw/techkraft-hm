import { queryOptions, useQuery } from '@tanstack/react-query';

import { toApiError } from '@/lib/api-error';
import { QueryConfig } from '@/lib/react-query';
import { getMovieById } from '@/shared/api/sdk.gen';
import type { Movie } from '@/shared/api/types.gen';

type MovieArgs = {
  movieId: string;
};

export const getMovie = async ({ movieId }: MovieArgs): Promise<Movie> => {
  const { data, error, response } = await getMovieById({
    path: { id: movieId },
  });

  if (!data?.data) {
    throw toApiError(error, response, 'Could not load the movie');
  }

  return data.data;
};

export const getMovieQueryOptions = ({ movieId }: MovieArgs) => {
  return queryOptions({
    queryKey: ['movie', movieId],
    queryFn: () => getMovie({ movieId }),
  });
};

type UseMovieOptions = {
  movieId: string;
  queryConfig?: QueryConfig<typeof getMovieQueryOptions>;
};

export const useMovie = ({ movieId, queryConfig }: UseMovieOptions) => {
  return useQuery({
    ...getMovieQueryOptions({ movieId }),
    ...queryConfig,
  });
};

import { queryOptions, useQuery } from '@tanstack/react-query';

import { toApiError } from '@/lib/api-error';
import { QueryConfig } from '@/lib/react-query';
import { listMovies } from '@/shared/api/sdk.gen';
import type { Movie } from '@/shared/api/types.gen';

export type MoviesFilters = {
  /** Case-insensitive part of the movie name. */
  search?: string;
  /** Only movies that are open (or closed) for booking. */
  currentActive?: boolean;
};

export const getMovies = async ({
  search,
  currentActive,
}: MoviesFilters = {}): Promise<Movie[]> => {
  const { data, error, response } = await listMovies({
    query: { search: search || undefined, currentActive },
  });

  if (!data?.data) {
    throw toApiError(error, response, 'Could not load the movies');
  }

  return data.data;
};

export const getMoviesQueryOptions = (filters: MoviesFilters = {}) => {
  return queryOptions({
    queryKey: ['movies', filters],
    queryFn: () => getMovies(filters),
  });
};

type UseMoviesOptions = {
  filters?: MoviesFilters;
  queryConfig?: QueryConfig<typeof getMoviesQueryOptions>;
};

export const useMovies = ({
  filters = {},
  queryConfig,
}: UseMoviesOptions = {}) => {
  return useQuery({
    ...getMoviesQueryOptions(filters),
    ...queryConfig,
  });
};

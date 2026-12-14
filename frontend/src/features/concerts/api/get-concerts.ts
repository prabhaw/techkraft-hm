import { queryOptions, useQuery } from '@tanstack/react-query';

import { toApiError } from '@/lib/api-error';
import { QueryConfig } from '@/lib/react-query';
import { listConcerts } from '@/shared/api/sdk.gen';
import type { Concert } from '@/shared/api/types.gen';

export type ConcertsFilters = {
  /** Case-insensitive part of the concert name. */
  search?: string;
  /** Only concerts that are open (or closed) for booking. */
  currentActive?: boolean;
};

export const getConcerts = async ({
  search,
  currentActive,
}: ConcertsFilters = {}): Promise<Concert[]> => {
  const { data, error, response } = await listConcerts({
    query: { search: search || undefined, currentActive },
  });

  if (!data?.data) {
    throw toApiError(error, response, 'Could not load the concerts');
  }

  return data.data;
};

export const getConcertsQueryOptions = (filters: ConcertsFilters = {}) => {
  return queryOptions({
    queryKey: ['concerts', filters],
    queryFn: () => getConcerts(filters),
  });
};

type UseConcertsOptions = {
  filters?: ConcertsFilters;
  queryConfig?: QueryConfig<typeof getConcertsQueryOptions>;
};

export const useConcerts = ({
  filters = {},
  queryConfig,
}: UseConcertsOptions = {}) => {
  return useQuery({
    ...getConcertsQueryOptions(filters),
    ...queryConfig,
  });
};

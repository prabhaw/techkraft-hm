import { queryOptions, useQuery } from '@tanstack/react-query';

import { toApiError } from '@/lib/api-error';
import { QueryConfig } from '@/lib/react-query';
import { getConcertById } from '@/shared/api/sdk.gen';
import type { Concert } from '@/shared/api/types.gen';

type ConcertArgs = {
  concertId: string;
};

export const getConcert = async ({
  concertId,
}: ConcertArgs): Promise<Concert> => {
  const { data, error, response } = await getConcertById({
    path: { id: concertId },
  });

  if (!data?.data) {
    throw toApiError(error, response, 'Could not load the concert');
  }

  return data.data;
};

export const getConcertQueryOptions = ({ concertId }: ConcertArgs) => {
  return queryOptions({
    queryKey: ['concert', concertId],
    queryFn: () => getConcert({ concertId }),
  });
};

type UseConcertOptions = {
  concertId: string;
  queryConfig?: QueryConfig<typeof getConcertQueryOptions>;
};

export const useConcert = ({ concertId, queryConfig }: UseConcertOptions) => {
  return useQuery({
    ...getConcertQueryOptions({ concertId }),
    ...queryConfig,
  });
};

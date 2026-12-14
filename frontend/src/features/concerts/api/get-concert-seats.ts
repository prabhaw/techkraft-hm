import { queryOptions, useQuery } from '@tanstack/react-query';

import { toApiError } from '@/lib/api-error';
import { QueryConfig } from '@/lib/react-query';
import { listConcertSeats } from '@/shared/api/sdk.gen';
import type { SeatCatalog } from '@/shared/api/types.gen';

type ConcertSeatsArgs = {
  concertId: string;
  /** The show date in the API's date format (an 8 PM show of that date). */
  date: string;
};

/**
 * The concert's ticket catalogue for a show: every seat with its tier and
 * price, per-tier availability counts, and the seats other users are
 * holding right now.
 */
export const getConcertSeats = async ({
  concertId,
  date,
}: ConcertSeatsArgs): Promise<SeatCatalog> => {
  const { data, error, response } = await listConcertSeats({
    path: { id: concertId },
    query: { date },
  });

  if (!data?.data) {
    throw toApiError(error, response, 'Could not load the seats');
  }

  return data.data;
};

export const getConcertSeatsQueryOptions = ({
  concertId,
  date,
}: ConcertSeatsArgs) => {
  return queryOptions({
    queryKey: ['concert-seats', concertId, date],
    queryFn: () => getConcertSeats({ concertId, date }),
  });
};

type UseConcertSeatsOptions = {
  concertId: string;
  /** Without a show date nothing is requested. */
  date?: string;
  queryConfig?: QueryConfig<typeof getConcertSeatsQueryOptions>;
};

export const useConcertSeats = ({
  concertId,
  date,
  queryConfig,
}: UseConcertSeatsOptions) => {
  return useQuery({
    ...getConcertSeatsQueryOptions({ concertId, date: date ?? '' }),
    enabled: date !== undefined,
    ...queryConfig,
  });
};

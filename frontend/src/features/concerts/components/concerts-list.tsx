import { keepPreviousData } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import * as React from 'react';

import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useDebouncedValue } from '@/hooks/use-debounced-value';

import { useConcerts } from '../api/get-concerts';

import { ConcertCard } from './concert-card';

export const ConcertsList = () => {
  const [search, setSearch] = React.useState('');
  const [onlyBookable, setOnlyBookable] = React.useState(false);
  const debouncedSearch = useDebouncedValue(search, 400);
  const searchId = React.useId();
  const onlyBookableId = React.useId();

  const hasFilters = debouncedSearch.trim() !== '' || onlyBookable;
  const concertsQuery = useConcerts({
    filters: {
      search: debouncedSearch.trim() || undefined,
      currentActive: onlyBookable ? true : undefined,
    },
    // Keeps the current results on screen while the next ones load.
    queryConfig: { placeholderData: keepPreviousData },
  });

  const clearFilters = () => {
    setSearch('');
    setOnlyBookable(false);
  };

  const toolbar = (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="relative sm:w-80">
        <label htmlFor={searchId} className="sr-only">
          Search concerts
        </label>
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400"
          aria-hidden="true"
        />
        <input
          id={searchId}
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search concerts"
          className="h-9 w-full rounded-md border border-input bg-white pl-9 pr-3 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
      </div>

      <label
        htmlFor={onlyBookableId}
        className="flex items-center gap-2 text-sm text-gray-700"
      >
        <input
          id={onlyBookableId}
          type="checkbox"
          checked={onlyBookable}
          onChange={(event) => setOnlyBookable(event.target.checked)}
          className="size-4 rounded border-gray-300"
        />
        Booking open only
      </label>
    </div>
  );

  if (concertsQuery.isLoading) {
    return (
      <div className="flex h-48 w-full items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (concertsQuery.isError) {
    return (
      <div role="alert" className="py-12 text-center">
        <p className="text-gray-900">{concertsQuery.error.message}</p>
        <Button
          className="mt-4"
          variant="outline"
          onClick={() => concertsQuery.refetch()}
        >
          Try again
        </Button>
      </div>
    );
  }

  const concerts = concertsQuery.data ?? [];

  if (concerts.length === 0) {
    return (
      <div>
        {toolbar}
        <div className="py-12 text-center">
          <p className="text-gray-500">
            {hasFilters
              ? 'No concerts match your search.'
              : 'There are no concerts to show yet.'}
          </p>
          {hasFilters && (
            <Button className="mt-4" variant="outline" onClick={clearFilters}>
              Clear filters
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div>
      {toolbar}
      {concertsQuery.isPlaceholderData && (
        <p className="sr-only" role="status">
          Searching concerts
        </p>
      )}
      <div
        className={`grid grid-cols-1 gap-6 transition-opacity sm:grid-cols-2 lg:grid-cols-3 ${
          concertsQuery.isPlaceholderData ? 'opacity-60' : ''
        }`}
      >
        {concerts.map((concert) => (
          <ConcertCard key={concert.id} concert={concert} />
        ))}
      </div>
    </div>
  );
};

import type { ActivityEventQuery } from '@ismou-workspace/core-contracts';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { fetchActivity } from '../../api/activity.api';

/** The events a query keeps, a page at a time; and the latest of all, for what to pick from. */
export function useActivity(query: ActivityEventQuery) {
  const pages = useInfiniteQuery({
    queryKey: ['admin', 'activity', query],
    queryFn: ({ pageParam, signal }) =>
      fetchActivity({ ...query, ...(pageParam && { cursor: pageParam }) }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: ({ nextCursor }) => nextCursor,
  });
  const latest = useQuery({
    queryKey: ['admin', 'activity', 'latest'],
    queryFn: ({ signal }) => fetchActivity({}, signal),
    enabled: Object.keys(query).length > 0,
  });
  const events = pages.data?.pages.flatMap((page) => page.events) ?? [];
  return { pages, events, known: [...(latest.data?.events ?? []), ...events] };
}

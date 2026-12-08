import type { ActivityEventQuery } from '@ismou-workspace/core-contracts';
import { useInfiniteQuery } from '@tanstack/react-query';
import { fetchActivityEvents } from '../../api/activity-events.api';

export const ACTIVITY_EVENTS_QUERY_KEY = ['activity-events'] as const;

/** The activity log, newest first, one page at a time (`fetchNextPage` loads older events). */
export function useActivityEvents(query: ActivityEventQuery) {
  return useInfiniteQuery({
    queryKey: [...ACTIVITY_EVENTS_QUERY_KEY, query],
    queryFn: ({ pageParam, signal }) =>
      fetchActivityEvents({ ...query, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

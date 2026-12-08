import {
  ACTIVITY_LOG_API_PATHS,
  ActivityEventPageSchema,
  type ActivityEventQuery,
  formatActivityEventQuery,
} from '@ismou-workspace/core-contracts';
import { fetchJson } from '@ismou-workspace/web-kit';

export function fetchActivityEvents(query: ActivityEventQuery, signal?: AbortSignal) {
  const search = formatActivityEventQuery(query);
  return fetchJson(
    search ? `${ACTIVITY_LOG_API_PATHS.events}?${search}` : ACTIVITY_LOG_API_PATHS.events,
    ActivityEventPageSchema,
    { signal },
  );
}

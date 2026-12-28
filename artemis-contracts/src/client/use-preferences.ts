import { useQuery } from '@tanstack/react-query';
import { ARTEMIS_TOPICS } from '../index.ts';
import { fetchArtemisPreferences } from './things.api.ts';

/** How the person likes Artemis, as Settings holds it. */
export function useArtemisPreferences() {
  return useQuery({
    queryKey: [ARTEMIS_TOPICS.preferences] as const,
    queryFn: ({ signal }) => fetchArtemisPreferences(signal),
  });
}

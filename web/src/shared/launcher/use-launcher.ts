import { useQuery } from '@tanstack/react-query';
import { fetchLauncher } from './launcher.api';

export const LAUNCHER_QUERY_KEY = ['launcher'] as const;

/** What the signed-in account can open from the app switcher. */
export function useLauncher() {
  return useQuery({
    queryKey: LAUNCHER_QUERY_KEY,
    queryFn: ({ signal }) => fetchLauncher(signal),
  });
}

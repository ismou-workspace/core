import type { AccountPreferences } from '@ismou-workspace/contracts';
import type {
  AccountWithPermissions,
  CurrentAccountResponse,
} from '@ismou-workspace/core-contracts';
import { type QueryClient, useQuery } from '@tanstack/react-query';
import { fetchCurrentSession } from '../api/sessions.api';

export const CURRENT_SESSION_QUERY_KEY = ['sessions', 'current'] as const;

export function useCurrentSession() {
  return useQuery({
    queryKey: CURRENT_SESSION_QUERY_KEY,
    queryFn: ({ signal }) => fetchCurrentSession(signal),
  });
}

/** Shows a changed account at once (the frame's menu), its preferences kept. */
export function setCurrentAccount(queryClient: QueryClient, current: AccountWithPermissions) {
  queryClient.setQueryData<CurrentAccountResponse>(CURRENT_SESSION_QUERY_KEY, (previous) => ({
    current,
    preferences: previous?.preferences ?? null,
  }));
}

/** Applies changed preferences at once (the language of every screen), the account kept. */
export function setCurrentPreferences(queryClient: QueryClient, preferences: AccountPreferences) {
  queryClient.setQueryData<CurrentAccountResponse>(CURRENT_SESSION_QUERY_KEY, (previous) =>
    previous ? { ...previous, preferences } : previous,
  );
}

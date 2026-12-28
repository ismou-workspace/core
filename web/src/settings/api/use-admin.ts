import type { InstallationState } from '@ismou-workspace/core-contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { fetchEnrolledApps, fetchInstallations, fetchRepositories } from './admin.api';
import { SETTINGS_INDEX_QUERY_KEY } from './use-settings-apps';

const APPS_QUERY_KEY = ['admin', 'apps'] as const;
const INSTALLATIONS_QUERY_KEY = ['admin', 'installations'] as const;
const REPOSITORIES_QUERY_KEY = ['admin', 'repositories'] as const;

/** An installation that moves is read again this often. */
export const INSTALLATION_POLL_MS = 1_000;

const MOVING: ReadonlySet<InstallationState> = new Set(['installing', 'starting']);

export function useEnrolledApps(enabled = true) {
  return useQuery({
    queryKey: APPS_QUERY_KEY,
    queryFn: ({ signal }) => fetchEnrolledApps(signal),
    enabled,
  });
}

export function useInstallations(enabled = true) {
  return useQuery({
    queryKey: INSTALLATIONS_QUERY_KEY,
    queryFn: ({ signal }) => fetchInstallations(signal),
    enabled,
    refetchInterval: ({ state }) =>
      state.data?.installations.some(({ state: at }) => MOVING.has(at))
        ? INSTALLATION_POLL_MS
        : false,
  });
}

export function useRepositories() {
  return useQuery({
    queryKey: REPOSITORIES_QUERY_KEY,
    queryFn: ({ signal }) => fetchRepositories(signal),
  });
}

/** After a change to the apps: the lists and Ismou's own settings pages are read again. */
export function useAppsChanged() {
  const queryClient = useQueryClient();
  return useCallback(
    () =>
      Promise.all(
        [
          APPS_QUERY_KEY,
          INSTALLATIONS_QUERY_KEY,
          REPOSITORIES_QUERY_KEY,
          SETTINGS_INDEX_QUERY_KEY,
          ['settings', 'page', 'core'],
          ['launcher'],
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
    [queryClient],
  );
}

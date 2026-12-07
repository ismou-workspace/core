import type {
  AppAddressingMode,
  AppRepositoryInput,
  AppUpdatePolicy,
  Installation,
} from '@ismou-workspace/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { LAUNCHER_QUERY_KEY } from '../../../shared/frame/use-launcher';
import {
  addRepository,
  fetchAppAddressing,
  fetchInstallations,
  fetchRepositories,
  fetchUpdatePolicy,
  installApp,
  removeRepository,
  setAppAddressing,
  setUpdatePolicy,
  uninstallApp,
  updateInstallation,
} from '../../api/marketplace.api';
import { ENROLLED_APPS_QUERY_KEY } from '../apps/use-enrolled-apps';

const MARKETPLACE_QUERY_KEY = ['marketplace'] as const;
const REPOSITORIES_QUERY_KEY = [...MARKETPLACE_QUERY_KEY, 'repositories'] as const;
const INSTALLATIONS_QUERY_KEY = [...MARKETPLACE_QUERY_KEY, 'installations'] as const;
const ADDRESSING_QUERY_KEY = [...MARKETPLACE_QUERY_KEY, 'addressing'] as const;
const UPDATE_POLICY_QUERY_KEY = [...MARKETPLACE_QUERY_KEY, 'update-policy'] as const;
/** While an app is being installed or starts, how often its state is asked again. */
const INSTALLING_REFRESH_MS = 2_000;

const isSettling = ({ state }: Installation) => state === 'installing' || state === 'starting';

export function useRepositories() {
  return useQuery({
    queryKey: REPOSITORIES_QUERY_KEY,
    queryFn: ({ signal }) => fetchRepositories(signal),
  });
}

/**
 * The installed apps, asked again while one of them settles. Once settled, it is enrolled: the
 * apps and the launcher show it.
 */
export function useInstallations() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: INSTALLATIONS_QUERY_KEY,
    queryFn: ({ signal }) => fetchInstallations(signal),
    refetchInterval: (query) =>
      query.state.data?.installations.some(isSettling) ? INSTALLING_REFRESH_MS : false,
  });
  const settling = query.data?.installations.some(isSettling) ?? false;
  const wasSettling = useRef(false);
  useEffect(() => {
    if (wasSettling.current && !settling) {
      void queryClient.invalidateQueries({ queryKey: ENROLLED_APPS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: LAUNCHER_QUERY_KEY });
    }
    wasSettling.current = settling;
  }, [settling, queryClient]);
  return query;
}

/** Everything the marketplace shows, and the apps (an uninstalled app is revoked). */
function useRefreshMarketplace() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: MARKETPLACE_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: ENROLLED_APPS_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: LAUNCHER_QUERY_KEY }),
    ]);
}

export function useAddRepository() {
  const refresh = useRefreshMarketplace();
  return useMutation({
    mutationFn: (input: AppRepositoryInput) => addRepository(input),
    onSuccess: refresh,
  });
}

export function useRemoveRepository() {
  const refresh = useRefreshMarketplace();
  return useMutation({ mutationFn: removeRepository, onSuccess: refresh });
}

export function useInstallApp() {
  const refresh = useRefreshMarketplace();
  return useMutation({ mutationFn: installApp, onSuccess: refresh });
}

export function useUpdateInstallation() {
  const refresh = useRefreshMarketplace();
  return useMutation({ mutationFn: updateInstallation, onSuccess: refresh });
}

/**
 * Updates several apps, one after the other (each restarts its server), telling each one as it
 * goes (`onUpdated`). Stops at the first refusal, the apps before it updated.
 */
export function useUpdateInstallations() {
  const refresh = useRefreshMarketplace();
  return useMutation({
    mutationFn: async ({
      appIds,
      onUpdated,
    }: {
      appIds: readonly string[];
      onUpdated: (appId: string) => void;
    }) => {
      try {
        for (const appId of appIds) {
          await updateInstallation(appId);
          onUpdated(appId);
        }
      } finally {
        await refresh();
      }
    },
  });
}

export function useUninstallApp() {
  const refresh = useRefreshMarketplace();
  return useMutation({
    mutationFn: ({ appId, deleteData }: { appId: string; deleteData: boolean }) =>
      uninstallApp(appId, deleteData),
    onSuccess: refresh,
  });
}

/** Where the apps Ismou runs live: under a path of its address, or on subdomains. */
export function useAppAddressing() {
  return useQuery({
    queryKey: ADDRESSING_QUERY_KEY,
    queryFn: ({ signal }) => fetchAppAddressing(signal),
  });
}

/** Switches where the apps live: each restarts at its new address (`useInstallations` follows). */
export function useSetAppAddressing() {
  const refresh = useRefreshMarketplace();
  return useMutation({
    mutationFn: (mode: AppAddressingMode) => setAppAddressing(mode),
    onSuccess: refresh,
  });
}

/** Whether Ismou installs the apps' patch releases by itself. */
export function useUpdatePolicy() {
  return useQuery({
    queryKey: UPDATE_POLICY_QUERY_KEY,
    queryFn: ({ signal }) => fetchUpdatePolicy(signal),
  });
}

/** Turns automatic updates on or off: shown switched at once, back as it was if that fails. */
export function useSetUpdatePolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: setUpdatePolicy,
    onMutate: async (automatic) => {
      await queryClient.cancelQueries({ queryKey: UPDATE_POLICY_QUERY_KEY });
      const previous = queryClient.getQueryData<AppUpdatePolicy>(UPDATE_POLICY_QUERY_KEY);
      queryClient.setQueryData<AppUpdatePolicy>(UPDATE_POLICY_QUERY_KEY, { automatic });
      return { previous };
    },
    onError: (_error, _automatic, context) => {
      if (context?.previous) queryClient.setQueryData(UPDATE_POLICY_QUERY_KEY, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: UPDATE_POLICY_QUERY_KEY }),
  });
}

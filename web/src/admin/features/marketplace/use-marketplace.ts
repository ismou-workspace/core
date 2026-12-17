import type {
  AppAddressingMode,
  AppRepositoryInput,
  Installation,
} from '@ismou-workspace/core-contracts';
import { toast } from '@ismou-workspace/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { LAUNCHER_QUERY_KEY } from '../../../shared/frame/use-launcher';
import { useMessages } from '../../../translations';
import {
  addRepository,
  fetchAppAddressing,
  fetchInstallations,
  fetchRepositories,
  installApp,
  removeRepository,
  restartInstallation,
  setAppAddressing,
  uninstallApp,
  updateInstallation,
} from '../../api/marketplace.api';
import { ENROLLED_APPS_QUERY_KEY } from '../apps/use-enrolled-apps';

const MARKETPLACE_QUERY_KEY = ['marketplace'] as const;
const REPOSITORIES_QUERY_KEY = [...MARKETPLACE_QUERY_KEY, 'repositories'] as const;
export const INSTALLATIONS_QUERY_KEY = [...MARKETPLACE_QUERY_KEY, 'installations'] as const;
const ADDRESSING_QUERY_KEY = [...MARKETPLACE_QUERY_KEY, 'addressing'] as const;
/** While an app is being installed or starts, how often its state is asked again. */
const INSTALLING_REFRESH_MS = 2_000;

/** An app being downloaded or started: nothing else is done to it, nor to the core, meanwhile. */
export const isSettling = ({ state }: Installation) =>
  state === 'installing' || state === 'starting';

export function useRepositories() {
  return useQuery({
    queryKey: REPOSITORIES_QUERY_KEY,
    queryFn: ({ signal }) => fetchRepositories(signal),
  });
}

/**
 * The installed apps, asked again while one of them settles. Once settled, it is enrolled: the
 * apps and the launcher show it, and a toast tells what happened, from the version it ran before
 * settling: installed, updated or restarted (one per app and version, however many lists watch
 * it).
 */
export function useInstallations() {
  const t = useMessages().admin.updates;
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: INSTALLATIONS_QUERY_KEY,
    queryFn: ({ signal }) => fetchInstallations({ signal }),
    refetchInterval: (query) =>
      query.state.data?.installations.some(isSettling) ? INSTALLING_REFRESH_MS : false,
  });
  const installations = query.data?.installations;
  const settling = installations?.some(isSettling) ?? false;
  const wasSettling = useRef(false);
  const previous = useRef<ReadonlyMap<string, Installation>>(new Map());
  /**
   * By app: the version it ran when last settled, `null` for one installed while watched; none
   * for one already settling when first seen (what it did is unknown: no toast).
   */
  const settledVersions = useRef(new Map<string, string | null>());
  const loaded = useRef(false);
  useEffect(() => {
    if (wasSettling.current && !settling) {
      void queryClient.invalidateQueries({ queryKey: ENROLLED_APPS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: LAUNCHER_QUERY_KEY });
    }
    wasSettling.current = settling;
  }, [settling, queryClient]);
  useEffect(() => {
    if (!installations) return;
    const watched = loaded.current;
    for (const installation of installations) {
      const before = previous.current.get(installation.appId);
      const { appId, name, version } = installation;
      if (watched && !before) settledVersions.current.set(appId, null);
      if (before && isSettling(before) && !isSettling(installation)) {
        const ranBefore = settledVersions.current.get(appId);
        const id = `installation-${appId}-${version}`;
        if (installation.state === 'running' && ranBefore !== undefined) {
          const message =
            ranBefore === null
              ? t.installed(name)
              : ranBefore === version
                ? t.restarted(name)
                : t.updated(name, version);
          toast.success(message, { id });
        } else if (installation.state === 'failed') {
          toast.error(t.failedNamed(name), { id, description: installation.error ?? undefined });
        }
      }
      if (!isSettling(installation)) settledVersions.current.set(appId, version);
    }
    previous.current = new Map(
      installations.map((installation) => [installation.appId, installation]),
    );
    loaded.current = true;
  }, [installations, t]);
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

/** Starts an installed app's server again, saying so: `useInstallations` tells when it runs. */
export function useRestartInstallation() {
  const t = useMessages().admin.updates;
  const refresh = useRefreshMarketplace();
  return useMutation({
    mutationFn: restartInstallation,
    onSuccess: (installation) => {
      toast(t.restarting(installation.name), { id: `installation-${installation.appId}-restart` });
      return refresh();
    },
  });
}

/**
 * Updates several apps, asked one after the other (each then restarts its server in the
 * background), telling each one as it goes (`onUpdated`). Stops at the first refusal, the apps
 * before it on their way.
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

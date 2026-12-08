import type { CoreStatus } from '@ismou-workspace/core-contracts';
import { toast } from '@ismou-workspace/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useMessages } from '../../../translations';
import { fetchCoreStatus, updateCore } from '../../api/core-update.api';

export const CORE_STATUS_QUERY_KEY = ['core-status'] as const;
/** While the core updates (and restarts, answering nothing), how often it is asked again. */
const UPDATING_REFRESH_MS = 1_500;
/** The version the core was updated to, kept across the reload that follows it. */
const UPDATED_KEY = 'ismou:core-updated';

/**
 * Where an update the administrator asked for stands, as the page sees it: the core's own state
 * while it answers, `restarting` while it doesn't (it restarts on the new version), `reloading`
 * once the new version answers (the page loads its new web client).
 */
export type CoreUpdatePhase = CoreStatus['update']['state'] | 'reloading';

/**
 * The core's version and its updates. While one runs, the core is asked again every moment, and
 * keeps being asked while it restarts: once its new version answers, the page reloads (its web
 * client changed), and a toast says so there.
 */
export function useCoreUpdate({ enabled = true }: { enabled?: boolean } = {}) {
  const t = useMessages().admin.core;
  const queryClient = useQueryClient();
  /** The version this page asked to update to, until it runs or the update failed. */
  const [target, setTarget] = useState<string>();
  const status = useQuery({
    queryKey: CORE_STATUS_QUERY_KEY,
    queryFn: ({ signal }) => fetchCoreStatus({ signal }),
    enabled,
    // Restarting, the core answers nothing (or its proxy a 502) for a few seconds: asked again
    // at the same pace until it is back.
    retry: target ? true : 3,
    retryDelay: (attempt) => (target ? UPDATING_REFRESH_MS : Math.min(1000 * 2 ** attempt, 30_000)),
    refetchInterval: (query) =>
      target || (query.state.data && query.state.data.update.state !== 'idle')
        ? UPDATING_REFRESH_MS
        : false,
  });
  const check = useMutation({
    mutationFn: () => fetchCoreStatus({ fresh: true }),
    onSuccess: (fresh) => {
      queryClient.setQueryData(CORE_STATUS_QUERY_KEY, fresh);
      if (fresh.release.status === 'up-to-date') toast.success(t.checked);
    },
  });
  const update = useMutation({
    mutationFn: updateCore,
    onSuccess: (updating) => {
      queryClient.setQueryData(CORE_STATUS_QUERY_KEY, updating);
      setTarget(updating.update.version ?? undefined);
    },
  });

  const data = status.data;
  const updatedTo = target && data?.version === target ? target : undefined;
  // The new version answers: its web client is loaded, and tells it.
  useEffect(() => {
    if (!updatedTo) return;
    sessionStorage.setItem(UPDATED_KEY, updatedTo);
    window.location.reload();
  }, [updatedTo]);
  // Back after that reload: the toast the update earned.
  useEffect(() => {
    const updated = sessionStorage.getItem(UPDATED_KEY);
    if (!updated || !data) return;
    sessionStorage.removeItem(UPDATED_KEY);
    if (data.version === updated) toast.success(t.updated(updated));
  }, [data, t]);
  // The core answers on its previous version, idle: the update failed (downloading, or the new
  // version didn't start and the launcher went back).
  useEffect(() => {
    if (!target || !data || data.version === target || data.update.state !== 'idle') return;
    if (status.isFetching) return;
    setTarget(undefined);
  }, [target, data, status.isFetching]);

  const phase: CoreUpdatePhase = updatedTo
    ? 'reloading'
    : target && (status.isError || data?.update.state === 'idle')
      ? 'restarting'
      : (data?.update.state ?? 'idle');

  return {
    status,
    check,
    update,
    phase,
    /** The core is being updated: apps are neither installed nor updated meanwhile. */
    updating: phase !== 'idle' || update.isPending,
  };
}

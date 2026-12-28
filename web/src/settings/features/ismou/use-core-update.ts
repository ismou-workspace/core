import { useUndoable } from '@ismou-workspace/app-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useMessages } from '../../../translations';
import { fetchCoreStatus, updateCore } from '../../api/admin.api';

export const CORE_STATUS_QUERY_KEY = ['admin', 'core'] as const;

/** While Ismou updates, its status is asked this often. */
export const UPDATE_POLL_MS = 2_000;

/** Ismou's version, and the update under way: it is followed until the new version answers. */
export function useCoreUpdate() {
  const t = useMessages().admin.ismou;
  const queryClient = useQueryClient();
  const { done } = useUndoable();
  /** The version being installed, kept while Ismou restarts and stops answering. */
  const [target, setTarget] = useState<string>();

  const status = useQuery({
    queryKey: CORE_STATUS_QUERY_KEY,
    queryFn: ({ signal }) => fetchCoreStatus(false, signal),
    retry: false,
    refetchInterval: ({ state }) =>
      target || (state.data && state.data.update.state !== 'idle') ? UPDATE_POLL_MS : false,
  });
  const data = status.data;

  useEffect(() => {
    if (!data) return;
    const { update, lastUpdate, version } = data;
    if (update.state !== 'idle' && update.version) setTarget(update.version);
    else if (target && version !== target && !status.isError) {
      if (update.error) {
        done({ message: t.notUpdated });
        setTarget(undefined);
      } else if (lastUpdate?.outcome === 'rolled-back' && lastUpdate.to === target) {
        setTarget(undefined);
      }
    }
  }, [data, target, status.isError, done, t]);

  const reload = target !== undefined && data?.version === target;
  useEffect(() => {
    if (reload) window.location.reload();
  }, [reload]);

  const update = useMutation({
    mutationFn: updateCore,
    onSuccess: (answer) => {
      queryClient.setQueryData(CORE_STATUS_QUERY_KEY, answer);
      if (answer.update.version) setTarget(answer.update.version);
    },
    onError: () => done({ message: t.notUpdated }),
  });

  const check = useMutation({
    mutationFn: () => fetchCoreStatus(true),
    onSuccess: (answer) => queryClient.setQueryData(CORE_STATUS_QUERY_KEY, answer),
    onError: () => done({ message: t.unreadable }),
  });

  return { status, target, update, check };
}

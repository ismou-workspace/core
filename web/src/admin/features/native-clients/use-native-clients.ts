import type { EntityTypeDefinition } from '@ismou-workspace/contracts';
import type { NativeClientManifest } from '@ismou-workspace/core-contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import {
  enrollNativeClient,
  fetchNativeClients,
  revokeNativeClient,
} from '../../api/native-clients.api';
import { useEnrolledApps } from '../apps/use-enrolled-apps';

export const NATIVE_CLIENTS_QUERY_KEY = ['native-clients'] as const;

export function useNativeClients({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: NATIVE_CLIENTS_QUERY_KEY,
    queryFn: ({ signal }) => fetchNativeClients(signal),
    enabled,
  });
}

function useRefreshNativeClients() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: NATIVE_CLIENTS_QUERY_KEY });
}

export function useEnrollNativeClient() {
  const refresh = useRefreshNativeClients();
  return useMutation({
    mutationFn: (manifest: NativeClientManifest) => enrollNativeClient({ manifest }),
    onSuccess: refresh,
  });
}

export function useRevokeNativeClient() {
  const refresh = useRefreshNativeClients();
  return useMutation({ mutationFn: revokeNativeClient, onSuccess: refresh });
}

/**
 * The entity types the enrolled apps declare, one definition per type: the labels of a native
 * client's permissions (it declares no type of its own).
 */
export function useDeclaredTypes(): EntityTypeDefinition[] {
  const apps = useEnrolledApps();
  return useMemo(() => {
    const byId = new Map<string, EntityTypeDefinition>();
    for (const app of apps.data?.apps ?? []) {
      for (const type of app.types) if (!byId.has(type.id)) byId.set(type.id, type);
    }
    return [...byId.values()];
  }, [apps.data]);
}

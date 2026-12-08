import type { EnrolledAppList, EnrollmentRequest } from '@ismou-workspace/core-contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LAUNCHER_QUERY_KEY } from '../../../shared/frame/use-launcher';
import {
  approveAppUpdate,
  declineAppUpdate,
  enrollApp,
  fetchEnrolledApps,
  reorderApps,
  reviewEnrollment,
  revokeApp,
} from '../../api/apps.api';

export const ENROLLED_APPS_QUERY_KEY = ['apps'] as const;

/**
 * `enabled: false` when the account may not list apps (`admin:apps:read`); `refreshEvery`: asked
 * again that often (milliseconds), while waiting for an app to tell something.
 */
export function useEnrolledApps({
  enabled = true,
  refreshEvery = false,
}: {
  enabled?: boolean;
  refreshEvery?: number | false;
} = {}) {
  return useQuery({
    queryKey: ENROLLED_APPS_QUERY_KEY,
    queryFn: ({ signal }) => fetchEnrolledApps(signal),
    enabled,
    refetchInterval: refreshEvery,
  });
}

/**
 * Puts the apps in a new order (`admin:apps:write`), shown at once: a refusal brings the previous
 * order back. The app switcher follows.
 */
export function useReorderApps() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (appIds: string[]) => reorderApps({ appIds }),
    onMutate: async (appIds) => {
      await queryClient.cancelQueries({ queryKey: ENROLLED_APPS_QUERY_KEY });
      const previous = queryClient.getQueryData<EnrolledAppList>(ENROLLED_APPS_QUERY_KEY);
      if (previous) {
        const byId = new Map(previous.apps.map((app) => [app.id, app]));
        const apps = appIds.flatMap((id) => byId.get(id) ?? []);
        queryClient.setQueryData<EnrolledAppList>(ENROLLED_APPS_QUERY_KEY, { apps });
      }
      return { previous };
    },
    onError: (_error, _appIds, context) => {
      if (context?.previous) queryClient.setQueryData(ENROLLED_APPS_QUERY_KEY, context.previous);
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ENROLLED_APPS_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: LAUNCHER_QUERY_KEY }),
      ]),
  });
}

/** The apps changed: the list and the app switcher follow. */
function useRefreshApps() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ENROLLED_APPS_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: LAUNCHER_QUERY_KEY }),
    ]);
}

/** Checks an app with the core (its URL, or its pasted manifest): what enrolling it would do. */
export function useReviewEnrollment() {
  return useMutation({ mutationFn: reviewEnrollment });
}

export function useEnrollApp() {
  const refresh = useRefreshApps();
  return useMutation({
    mutationFn: (request: EnrollmentRequest) => enrollApp(request),
    onSuccess: refresh,
  });
}

/** Approves (`true`) or declines (`false`) an app's pending update. */
export function useDecideAppUpdate() {
  const refresh = useRefreshApps();
  return useMutation({
    mutationFn: async ({ appId, approve }: { appId: string; approve: boolean }) => {
      if (approve) await approveAppUpdate(appId);
      else await declineAppUpdate(appId);
    },
    onSuccess: refresh,
  });
}

export function useRevokeApp() {
  const refresh = useRefreshApps();
  return useMutation({
    mutationFn: ({ appId, deleteFiles }: { appId: string; deleteFiles: boolean }) =>
      revokeApp(appId, { deleteFiles: deleteFiles ? 'true' : 'false' }),
    onSuccess: refresh,
  });
}

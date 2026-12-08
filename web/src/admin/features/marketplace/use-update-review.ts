import type { EnrolledApp, Installation } from '@ismou-workspace/core-contracts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useEnrolledApps } from '../apps/use-enrolled-apps';

/** Once its new version runs, how long an app has to send what it asks for. */
const MANIFEST_WAIT_MS = 30_000;
/** Meanwhile, how often the apps are asked again. */
const MANIFEST_REFRESH_MS = 2_000;

/** An enrolled app whose update waits for an administrator. */
export type AppWithPendingUpdate = EnrolledApp & {
  pendingUpdate: NonNullable<EnrolledApp['pendingUpdate']>;
};

/** An app updated here, on its way to its new version. */
interface Awaited {
  /** The version installed when the update was asked for. */
  from: string | undefined;
  /** Its installation was seen installing or starting since. */
  settling: boolean;
  /** When its new version came to run; `null` before. */
  ranAt: number | null;
}

const isSettling = ({ state }: Installation) => state === 'installing' || state === 'starting';

/**
 * The review of what the apps updated here now ask for. An updated app installs, starts, then
 * sends its manifest: when it asks for more, its update waits for an administrator, and its
 * review is what this hands out, one app at a time. An app that asks for nothing more in time
 * (or fails) is no longer waited for.
 */
export function useUpdateReview({
  enabled,
  installations,
}: {
  /** The account may decide updates (`admin:apps:write`). */
  enabled: boolean;
  installations: readonly Installation[] | undefined;
}) {
  const [awaiting, setAwaiting] = useState<ReadonlyMap<string, Awaited>>(() => new Map());
  const waitingForManifest = [...awaiting.values()].some(({ ranAt }) => ranAt !== null);
  const apps = useEnrolledApps({
    enabled: enabled && awaiting.size > 0,
    refreshEvery: waitingForManifest && MANIFEST_REFRESH_MS,
  });

  const change = useCallback(
    (apply: (next: Map<string, Awaited>) => void) =>
      setAwaiting((current) => {
        const next = new Map(current);
        apply(next);
        return next;
      }),
    [],
  );

  // Follows each installation: settling, then running its new version (or failing: there is
  // nothing to review then).
  useEffect(() => {
    for (const [appId, awaited] of awaiting) {
      if (awaited.ranAt !== null) continue;
      const installation = installations?.find((candidate) => candidate.appId === appId);
      if (!installation) continue;
      if (isSettling(installation)) {
        if (!awaited.settling) change((next) => next.set(appId, { ...awaited, settling: true }));
        continue;
      }
      // Still the old version, before its update was seen under way.
      if (!awaited.settling && installation.version === awaited.from) continue;
      change((next) => {
        if (installation.state === 'running') next.set(appId, { ...awaited, ranAt: Date.now() });
        else next.delete(appId);
      });
    }
  }, [awaiting, installations, change]);

  const reviewing = useMemo(() => {
    for (const [appId, { ranAt }] of awaiting) {
      const app = apps.data?.apps.find(({ id }) => id === appId);
      if (ranAt !== null && app?.pendingUpdate) return app as AppWithPendingUpdate;
    }
    return undefined;
  }, [awaiting, apps.data]);

  // An app that asked for nothing more in time: its update applied by itself.
  const { dataUpdatedAt } = apps;
  useEffect(() => {
    if (!dataUpdatedAt) return;
    for (const [appId, { ranAt }] of awaiting) {
      const app = apps.data?.apps.find(({ id }) => id === appId);
      if (ranAt !== null && !app?.pendingUpdate && dataUpdatedAt - ranAt > MANIFEST_WAIT_MS) {
        change((next) => next.delete(appId));
      }
    }
  }, [dataUpdatedAt, awaiting, apps.data, change]);

  return {
    /** Waits for that app's new version, to review what it asks for. */
    awaitUpdate: useCallback(
      (appId: string) => {
        const from = installations?.find((candidate) => candidate.appId === appId)?.version;
        change((next) => next.set(appId, { from, settling: false, ranAt: null }));
      },
      [installations, change],
    ),
    /** The app whose update to review now, if any. */
    reviewing,
    /** That review is over (decided, or put off: the apps page keeps it). */
    reviewed: useCallback((appId: string) => change((next) => next.delete(appId)), [change]),
  };
}

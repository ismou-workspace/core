import type { Installation } from '@ismou-workspace/core-contracts';
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
  Button,
  ErrorAlert,
  Progress,
  Stack,
} from '@ismou-workspace/ui';
import { ArrowsClockwiseIcon } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { useMessages } from '../../../translations';
import { isSettling, useUpdateInstallations } from './use-marketplace';

/** Once all are done, how long the full bar stays before the bar goes. */
const DONE_LINGER_MS = 1_200;

/** The updates an administrator may run now: compatible, of apps not busy already. */
export function runnableUpdates(installations: readonly Installation[]): Installation[] {
  return installations.filter(
    (installation) =>
      installation.update?.compatibility === 'compatible' && !isSettling(installation),
  );
}

export interface AppUpdatesBarProps {
  installations: readonly Installation[];
  canWrite: boolean;
  /** Ismou is being updated: apps wait until it is back. */
  coreUpdating: boolean;
  /** An app was asked to update: its new version is on its way. */
  onUpdated?: (appId: string) => void;
}

/**
 * The apps' updates, above their list, from one on: how many, and one button updating them all.
 * While they run, the bar counts them done; an update waiting for a newer Ismou is named.
 */
export function AppUpdatesBar({
  installations,
  canWrite,
  coreUpdating,
  onUpdated,
}: AppUpdatesBarProps) {
  const t = useMessages().admin.updates;
  const updateAll = useUpdateInstallations();
  /** The apps of the last "Update all", with the version each had. */
  const [batch, setBatch] = useState<{ appIds: string[]; from: Record<string, string> }>();

  const inBatch = batch
    ? installations.filter((installation) => batch.appIds.includes(installation.appId))
    : [];
  const done = batch
    ? inBatch.filter(
        (installation) =>
          !isSettling(installation) &&
          (installation.version !== batch.from[installation.appId] ||
            installation.state === 'failed'),
      ).length
    : 0;
  const total = batch?.appIds.length ?? 0;
  const finished = batch !== undefined && done === total && !updateAll.isPending;

  useEffect(() => {
    if (!finished) return;
    const timer = setTimeout(() => setBatch(undefined), DONE_LINGER_MS);
    return () => clearTimeout(timer);
  }, [finished]);

  const runnable = runnableUpdates(installations).filter(
    ({ appId }) => !batch?.appIds.includes(appId),
  );
  const waiting = installations.filter(
    (installation) => installation.update?.compatibility === 'core-outdated',
  );
  if (!batch && runnable.length === 0 && waiting.length === 0) return null;

  function runAll() {
    const appIds = runnable.map(({ appId }) => appId);
    setBatch({
      appIds,
      from: Object.fromEntries(runnable.map(({ appId, version }) => [appId, version])),
    });
    updateAll.mutate(
      { appIds, onUpdated: (appId) => onUpdated?.(appId) },
      { onError: () => setBatch(undefined) },
    );
  }

  const waitingNames = new Intl.ListFormat().format(waiting.map(({ name }) => name));

  return (
    <Stack gap="sm">
      <Alert variant="info">
        <ArrowsClockwiseIcon />
        <AlertTitle aria-live="polite">
          {batch
            ? t.updating(done, total)
            : runnable.length > 0
              ? t.available(runnable.length)
              : t.needsCoreTitle(waiting.length)}
        </AlertTitle>
        <AlertDescription>
          {batch ? (
            <Progress
              aria-label={t.updating(done, total)}
              value={total ? Math.max(8, (done / total) * 100) : null}
            />
          ) : coreUpdating ? (
            <p>{t.waitingForCore}</p>
          ) : (
            runnable.length > 0 && <p>{t.description}</p>
          )}
          {waiting.length > 0 && !batch && <p>{t.needsCore(waitingNames)}</p>}
        </AlertDescription>
        {canWrite && runnable.length > 0 && !batch && (
          <AlertAction>
            <Button
              size="sm"
              loading={updateAll.isPending}
              disabled={coreUpdating}
              title={coreUpdating ? t.waitingForCore : undefined}
              onClick={runAll}
            >
              <ArrowsClockwiseIcon />
              {runnable.length === 1 ? t.updateOne : t.updateAll}
            </Button>
          </AlertAction>
        )}
      </Alert>
      <ErrorAlert title={t.failed} error={updateAll.error} />
    </Stack>
  );
}

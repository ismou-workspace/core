import { useUndoable } from '@ismou-workspace/app-react';
import type { Installation } from '@ismou-workspace/core-contracts';
import { Button, Spinner } from '@ismou-workspace/ui';
import { useState } from 'react';
import { useHasPermission } from '../../../shared/session/use-current-account';
import { useMessages } from '../../../translations';
import { fetchInstallations, updateInstallation } from '../../api/admin.api';
import { INSTALLATION_POLL_MS, useAppsChanged, useInstallations } from '../../api/use-admin';

/** How long one app's update is followed before the next one starts. */
const POLLS = 120;

/** Waits until the app runs the version, or has failed to. */
async function updated(appId: string, version: string): Promise<boolean> {
  for (let poll = 0; poll < POLLS; poll++) {
    const { installations } = await fetchInstallations();
    const now = installations.find((one) => one.appId === appId);
    if (!now || now.state === 'failed' || now.state === 'waiting') return false;
    if (now.version === version && now.state === 'running') return true;
    await new Promise((resolve) => setTimeout(resolve, INSTALLATION_POLL_MS));
  }
  return false;
}

const updatable = (installations: readonly Installation[]) =>
  installations.filter(({ update }) => update?.compatibility === 'compatible');

/** Every app with an update that runs here, one after the other. */
export function UpdateAll() {
  const t = useMessages().admin.apps;
  const writes = useHasPermission('admin:apps:write');
  const installations = useInstallations().data?.installations ?? [];
  const changed = useAppsChanged();
  const { done } = useUndoable();
  const [progress, setProgress] = useState<{ app: string; index: number; total: number }>();
  const due = updatable(installations);

  async function run() {
    for (const [index, { appId, name, update }] of due.entries()) {
      setProgress({ app: name, index: index + 1, total: due.length });
      try {
        await updateInstallation(appId);
        if (!(await updated(appId, update?.version ?? ''))) {
          done({ message: t.updateFailed(name) });
        }
      } catch {
        done({ message: t.updateFailed(name) });
      }
      await changed();
    }
    setProgress(undefined);
  }

  if (progress) {
    return (
      <p role="status" className="flex items-center gap-3">
        <Spinner />
        {t.updatingAll(progress.app, progress.index, progress.total)}
      </p>
    );
  }
  if (!writes || !due.length) return null;
  return (
    <div>
      <Button variant="ink" onClick={() => void run()}>
        {t.updateAll}
      </Button>
    </div>
  );
}

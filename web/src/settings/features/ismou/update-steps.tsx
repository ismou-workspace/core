import type { CoreStatus } from '@ismou-workspace/core-contracts';
import { Steps } from '@ismou-workspace/ui';
import { useMessages } from '../../../translations';

/** Where an update is: downloading, installing, restarting, or done and to be reloaded. */
export function stepOf(status: CoreStatus, target: string, unreachable: boolean): number {
  if (status.version === target) return 3;
  if (unreachable || status.update.state === 'restarting') return 2;
  return status.update.state === 'installing' ? 1 : 0;
}

export function UpdateSteps({ at }: { at: number }) {
  const t = useMessages().admin.ismou;
  return (
    <div data-surface className="rounded-box bg-white p-2 shadow-rest">
      <Steps
        steps={[t.download, t.install, t.restart, t.reload].map((label, index) => ({
          id: String(index),
          label,
          state: index < at ? 'done' : index === at ? 'running' : 'todo',
        }))}
      />
      <p className="px-5 pb-3 text-grey text-small">{t.leave}</p>
    </div>
  );
}

import type { BackupManifest } from './backup.store';
import { type BackupInput, makeBackup } from './backup-copy';
import { type StageInput, stageRestore } from './backup-stage';

/* What the worker thread does: copying blocks its thread for minutes. */

export type BackupTask =
  | { kind: 'backup'; input: BackupInput }
  | { kind: 'stage'; input: StageInput };

/** Either way, the manifest of the backup made or staged. */
export function runBackupTask(
  task: BackupTask,
  onApp: (name: string) => void = () => {},
): Promise<BackupManifest> {
  return task.kind === 'backup' ? makeBackup(task.input, { onApp }) : stageRestore(task.input);
}

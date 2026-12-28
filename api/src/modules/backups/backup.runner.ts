import { Worker } from 'node:worker_threads';
import type { BackupManifest } from './backup.store';
import type { BackupTask } from './backup.task';
import { NotEnoughSpaceError } from './backup-copy';

export type WorkerMessage =
  | { app: string }
  | { result: BackupManifest }
  | { error: string; needed?: number };

/** Runs a task, telling each app as its turn comes; stopped by `signal`. */
export type BackupRunner = (
  task: BackupTask,
  onApp: (name: string) => void,
  signal?: AbortSignal,
) => Promise<BackupManifest>;

/** From the sources in development, beside the bundle in the built core. */
const FROM_SOURCES = import.meta.url.endsWith('.ts');

/** Each task in a worker thread of its own. */
export const runInWorker: BackupRunner = (task, onApp, signal) =>
  new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL(FROM_SOURCES ? './backup.worker.ts' : './backup.worker.mjs', import.meta.url),
      { workerData: task, ...(FROM_SOURCES && { execArgv: ['--import', 'tsx'] }) },
    );
    const stop = () => void worker.terminate();
    signal?.addEventListener('abort', stop, { once: true });
    let settled = false;
    const settle = (run: () => void) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', stop);
      run();
    };
    worker.on('message', (message: WorkerMessage) => {
      if ('app' in message) return onApp(message.app);
      settle(() => {
        if ('result' in message) resolve(message.result);
        else if (message.needed) reject(new NotEnoughSpaceError(message.needed));
        else reject(new Error(message.error));
      });
    });
    worker.on('error', (error) => settle(() => reject(error)));
    worker.on('exit', () => settle(() => reject(new Error('The copy stopped before its end.'))));
  });

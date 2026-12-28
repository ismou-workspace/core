import { parentPort, workerData } from 'node:worker_threads';
import type { WorkerMessage } from './backup.runner';
import { type BackupTask, runBackupTask } from './backup.task';
import { NotEnoughSpaceError } from './backup-copy';

const send = (message: WorkerMessage) => parentPort?.postMessage(message);

runBackupTask(workerData as BackupTask, (app) => send({ app })).then(
  (result) => send({ result }),
  (error: Error) =>
    send({
      error: error.message,
      ...(error instanceof NotEnoughSpaceError && { needed: error.needed }),
    }),
);

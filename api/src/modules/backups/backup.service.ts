import { access, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { isLaterVersion } from '@ismou-workspace/contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { RecordActivity } from '../activity/activity-log.service';
import type { BackupRunner } from './backup.runner';
import {
  type BackupKeep,
  type BackupManifest,
  keyIdOf,
  listBackups,
  pruneBackups,
  readManifest,
  removePartialBackups,
} from './backup.store';
import { type BackupApp, NotEnoughSpaceError } from './backup-copy';
import { markStaged, removeOldRestoreData, stagingFolder, takeDoneRestore } from './backup-restore';
import { type BackupFrequency, lastDue, nextRun } from './backup-schedule';

/** After the start, for a run missed while the server was off; and between two tries. */
const LATE_DELAY_MS = 10 * 60 * 1000;

export interface BackupSchedule {
  frequency: BackupFrequency;
  keep: BackupKeep;
  /** Where backups go, when not the default folder. */
  folder?: string | undefined;
}

export interface BackupFailure {
  at: string;
  reason: string;
  /** The bytes that were lacking, when space was. */
  needed?: number | undefined;
}

/** What a restore needs: only a core its launcher restarts has it. */
export interface RestoreOptions {
  /** Whether the key is `SECRET_KEY`: no key file takes its place then. */
  keyFromEnvironment: boolean;
  runtimeModules: string;
  /** Stops the core: its launcher starts it again, and the staged data takes its place. */
  restart: () => void;
}

export interface RestoreState {
  /** The step a restore is at. */
  step: 'checking' | 'restarting' | null;
  /** Why the last one failed. */
  failure: string | null;
}

/** Why a restore can't start, in a way the page says in its reader's words. */
export class RestoreRefused extends Error {
  override readonly name = 'RestoreRefused';
  readonly reason: 'no-launcher' | 'newer' | 'environment-key' | 'key-needed' | 'wrong-key';

  constructor(reason: RestoreRefused['reason']) {
    super(reason);
    this.reason = reason;
  }
}

export interface BackupServiceOptions {
  restore?: RestoreOptions | undefined;
  databasePath: string;
  /** `BACKUP_FOLDER`. */
  defaultFolder: string;
  appsFolder: string | null;
  coreHome: string | null;
  coreVersion: string;
  /** The core's key. */
  key: Uint8Array;
  settings: {
    backupSchedule: () => BackupSchedule;
    setBackupSchedule: (schedule: BackupSchedule, updatedBy: string) => void;
    backupFailure: () => BackupFailure | undefined;
    setBackupFailure: (failure: BackupFailure | null) => void;
  };
  run: BackupRunner;
  apps: () => Promise<BackupApp[]>;
  notCovered: () => BackupManifest['notCovered'];
  /** Why no copy can be made now: Ismou or an app is being changed. */
  blocked: () => string | null;
  /** Since when there has been anything to save: the first account. */
  dataSince: () => Date | null;
  recordActivity: RecordActivity;
  /** Tells the administrators. */
  failed: (failure: BackupFailure) => Promise<void>;
  logger: Logger;
  now?: () => Date;
}

const inside = (folder: string, path: string) => {
  const from = relative(folder, path);
  return from === '' || (!from.startsWith(`..${sep}`) && from !== '..' && !isAbsolute(from));
};

/** The device a folder is, or will be, on. */
async function deviceOf(folder: string): Promise<number> {
  for (let current = folder; ; current = dirname(current)) {
    const found = await stat(current).catch(() => undefined);
    if (found || current === dirname(current)) return found?.dev ?? -1;
  }
}

/**
 * The backups of everything people keep: when they run, what they are, and the one running. One
 * at a time, and never while Ismou or an app changes.
 */
export function createBackupService({
  databasePath,
  defaultFolder,
  appsFolder,
  coreHome,
  coreVersion,
  key,
  settings,
  run,
  apps,
  notCovered,
  blocked,
  dataSince,
  recordActivity,
  failed,
  logger,
  restore,
  now = () => new Date(),
}: BackupServiceOptions) {
  let restoring: RestoreState = { step: null, failure: null };
  /** The copy under way, and the app it is at. */
  let running: { app: string | null } | null = null;
  /** Held while something else (a restore) reads the backups or changes the data. */
  let held = false;
  let timer: NodeJS.Timeout | undefined;
  let scheduled = false;
  const stopped = new AbortController();

  const folder = () => resolve(settings.backupSchedule().folder ?? defaultFolder);
  const busy = () => running !== null || held;

  function checkFree() {
    if (busy()) throw new HTTPException(409, { message: 'A backup or a restore is running.' });
    const reason = blocked();
    if (reason) throw new HTTPException(409, { message: reason });
  }

  async function make(requestedBy: string | null): Promise<void> {
    try {
      const target = folder();
      const manifest = await run(
        {
          kind: 'backup',
          input: {
            databasePath,
            key,
            target,
            appsFolder,
            apps: await apps(),
            notCovered: notCovered(),
            coreVersion,
          },
        },
        (app) => {
          if (running) running.app = app;
        },
        stopped.signal,
      );
      settings.setBackupFailure(null);
      recordActivity({ action: 'admin:backup-made', accountId: requestedBy });
      logger.info({ backup: manifest.id }, 'Backup made');
      await pruneBackups(target, settings.backupSchedule().keep, now()).catch((error) =>
        logger.warn({ err: error }, 'Old backups could not be removed'),
      );
    } catch (error) {
      if (stopped.signal.aborted) return;
      logger.error({ err: error }, 'A backup failed');
      const failure: BackupFailure = {
        at: now().toISOString(),
        reason: error instanceof Error ? error.message : String(error),
        ...(error instanceof NotEnoughSpaceError && { needed: error.needed }),
      };
      // A killed worker leaves its partial folder: it goes now rather than at the next start.
      await removePartialBackups(folder()).catch(() => undefined);
      settings.setBackupFailure(failure);
      recordActivity({ action: 'admin:backup-failed', accountId: requestedBy });
      await failed(failure).catch((each) => logger.warn({ err: each }, 'Nobody could be told'));
    } finally {
      running = null;
      if (coreHome) removeOldRestoreData(coreHome, now());
      if (scheduled) arm();
    }
  }

  /** Waits for the next run; computed again after each, and when the frequency changes. */
  function arm(delay?: number) {
    clearTimeout(timer);
    const { frequency } = settings.backupSchedule();
    timer = setTimeout(
      () => {
        // Something is changing: a little later.
        if (busy() || blocked()) return arm(LATE_DELAY_MS);
        running = { app: null };
        void make(null);
      },
      delay ?? nextRun(now(), frequency).getTime() - now().getTime(),
    );
    timer.unref();
  }

  return {
    busy,
    folder,
    schedule: () => settings.backupSchedule(),
    running: () => (running ? { ...running } : null),
    lastFailure: () => settings.backupFailure() ?? null,
    list: () => listBackups(folder()),

    /** Whether losing the disk of the data would lose the backups too. */
    async onSameDisk() {
      return (await deviceOf(folder())) === (await deviceOf(dirname(resolve(databasePath))));
    },

    /** Starts a backup; the answer resolves once it has ended, well or not. */
    start(requestedBy: string | null): { done: Promise<void> } {
      checkFree();
      running = { app: null };
      return { done: make(requestedBy) };
    },

    /** Keeps the backups from running while `task` does. */
    hold(): () => void {
      checkFree();
      held = true;
      return () => {
        held = false;
      };
    },

    /**
     * Changes when backups run, how long they stay or where they go. A folder is taken only if
     * the core can write there and it is neither the apps' nor the core's own: `false` otherwise.
     */
    async change(update: Partial<BackupSchedule>, updatedBy: string): Promise<boolean> {
      if (update.folder !== undefined) {
        const target = update.folder;
        const taken = [appsFolder, coreHome].some(
          (each) => each && inside(resolve(each), resolve(target)),
        );
        if (!isAbsolute(target) || taken) return false;
        const probe = join(target, `.ismou-${process.pid}`);
        try {
          await mkdir(target, { recursive: true, mode: 0o700 });
          await access(target);
          await writeFile(probe, '');
          await rm(probe);
        } catch {
          return false;
        }
      }
      settings.setBackupSchedule({ ...settings.backupSchedule(), ...update }, updatedBy);
      recordActivity({ action: 'admin:backup-updated', accountId: updatedBy });
      if (scheduled) arm();
      return true;
    },

    /** Whether this core can restore: it needs its launcher to start it again. */
    canRestore: () => restore !== undefined,
    restoreState: () => ({ ...restoring }),
    /** Whether a backup was made under another key than the core's. */
    needsKey: ({ keyId }: BackupManifest) => keyId !== keyIdOf(key),

    /**
     * Checks and stages a backup, then restarts the core on it. Refused before anything when it
     * can't be; `done` resolves once the restart is asked for, or the staging has failed.
     */
    async restore(
      id: string,
      requestedBy: string | null,
      suppliedKey?: string,
    ): Promise<{ done: Promise<void> }> {
      if (!restore || !coreHome) throw new RestoreRefused('no-launcher');
      const release = this.hold();
      let backupKey = key;
      let manifest: BackupManifest | undefined;
      try {
        manifest = await readManifest(folder(), id);
        if (!manifest) throw new HTTPException(404, { message: 'Not found.' });
        if (isLaterVersion(manifest.coreVersion, coreVersion)) throw new RestoreRefused('newer');
        if (manifest.keyId !== keyIdOf(key)) {
          if (restore.keyFromEnvironment) throw new RestoreRefused('environment-key');
          if (suppliedKey === undefined) throw new RestoreRefused('key-needed');
          backupKey = Buffer.from(suppliedKey.trim(), 'base64url');
          if (manifest.keyId !== keyIdOf(backupKey)) throw new RestoreRefused('wrong-key');
        }
      } catch (error) {
        release();
        throw error;
      }

      restoring = { step: 'checking', failure: null };
      const staging = stagingFolder(coreHome, id);
      const stage = async () => {
        await mkdir(coreHome, { recursive: true });
        await run(
          {
            kind: 'stage',
            input: {
              folder: folder(),
              id,
              staging,
              key: backupKey,
              databaseName: basename(databasePath),
              writeKeyFile: !restore.keyFromEnvironment,
              runtimeModules: restore.runtimeModules,
            },
          },
          () => {},
          stopped.signal,
        );
        markStaged(coreHome, { id, requestedBy });
        restoring = { step: 'restarting', failure: null };
        // Still held: nothing else starts before the core stops.
        restore.restart();
      };
      return {
        done: stage().catch(async (error: unknown) => {
          logger.error({ err: error, backup: id }, 'A restore could not be staged');
          await rm(staging, { recursive: true, force: true });
          restoring = { step: null, failure: error instanceof Error ? error.message : `${error}` };
          release();
        }),
      };
    },

    /** Writes down the restore this start applied. */
    recordRestore() {
      const done = coreHome ? takeDoneRestore(coreHome) : undefined;
      if (done) recordActivity({ action: 'admin:backup-restored', accountId: done.requestedBy });
    },

    /** Runs the backups from now on; one missed while the server was off comes shortly. */
    async startSchedule() {
      scheduled = true;
      if (coreHome) removeOldRestoreData(coreHome, now());
      await removePartialBackups(folder()).catch(() => undefined);
      const [latest] = await listBackups(folder());
      const since = latest ? new Date(latest.createdAt) : dataSince();
      const due = lastDue(now(), settings.backupSchedule().frequency);
      arm(since && since < due ? LATE_DELAY_MS : undefined);
    },

    /** The core stops: so does the copy. */
    stop() {
      scheduled = false;
      clearTimeout(timer);
      stopped.abort();
    },
  };
}

export type BackupService = ReturnType<typeof createBackupService>;

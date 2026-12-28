import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { APPS_BACKUP_FOLDER } from './backup.store';

/*
 * The second half of a restore, before the core opens its database: what was staged takes the
 * place of the data, by renames only, each noted so that a stop resumes where it was.
 */

export interface RestoreDataPaths {
  databasePath: string;
  /** `CORE_HOME`: where the restore is staged and noted. */
  coreHome: string;
  appsFolder: string | null;
}

/** A restore asked for and staged. */
export interface PendingRestore {
  id: string;
  requestedBy: string | null;
}

interface RestoreFile extends PendingRestore {
  state: 'staged';
  /** How many steps are done. */
  step: number;
}

/** A restore done, until it is written to the activity log. */
export interface DoneRestore extends PendingRestore {
  at: string;
  recorded: boolean;
}

/** What was there before stays this long. */
export const BEFORE_RESTORE_MS = 7 * 24 * 60 * 60 * 1000;

export const stagingFolder = (coreHome: string, id: string) => join(coreHome, `restore-${id}`);
const pendingFile = (coreHome: string) => join(coreHome, 'restore.json');
const doneFile = (coreHome: string) => join(coreHome, 'last-restore.json');
const beforeFolder = (coreHome: string) => join(coreHome, 'before-restore');

function readJson<T>(path: string): T | undefined {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

/** Whole or not at all. */
function writeJson(path: string, value: unknown) {
  writeFileSync(`${path}.tmp`, `${JSON.stringify(value)}\n`);
  renameSync(`${path}.tmp`, path);
}

/** Notes that the staged restore is to be applied at the next start. */
export function markStaged(coreHome: string, pending: PendingRestore) {
  writeJson(pendingFile(coreHome), { ...pending, state: 'staged', step: 0 } satisfies RestoreFile);
}

/** A rename; across disks, a copy that is complete before the source goes. */
function move(from: string, to: string) {
  if (!existsSync(from)) return;
  try {
    mkdirSync(dirname(to), { recursive: true });
    renameSync(from, to);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error;
    if (!existsSync(to)) {
      const partial = `${to}.moving`;
      rmSync(partial, { recursive: true, force: true });
      cpSync(from, partial, { recursive: true, preserveTimestamps: true, verbatimSymlinks: true });
      renameSync(partial, to);
    }
    rmSync(from, { recursive: true, force: true });
  }
}

function stepsOf({ databasePath, coreHome, appsFolder }: RestoreDataPaths, id: string) {
  const before = beforeFolder(coreHome);
  const staging = stagingFolder(coreHome, id);
  const name = basename(databasePath);
  const database = ['', '-wal', '-shm', '.key'];
  return [
    () => {
      rmSync(before, { recursive: true, force: true });
      mkdirSync(before, { recursive: true, mode: 0o700 });
    },
    ...database.map(
      (suffix) => () => move(`${databasePath}${suffix}`, join(before, `${name}${suffix}`)),
    ),
    ...(appsFolder ? [() => move(appsFolder, join(before, APPS_BACKUP_FOLDER))] : []),
    () => move(join(staging, name), databasePath),
    () => move(join(staging, `${name}.key`), `${databasePath}.key`),
    ...(appsFolder ? [() => move(join(staging, APPS_BACKUP_FOLDER), appsFolder)] : []),
  ];
}

/**
 * Applies a staged restore, if there is one: `true` when the data was replaced. `afterStep` is
 * told of each step done (tests stop it there).
 */
export function applyPendingRestore(
  paths: RestoreDataPaths,
  { afterStep }: { afterStep?: (step: number) => void } = {},
): boolean {
  const file = pendingFile(paths.coreHome);
  const pending = readJson<RestoreFile>(file);
  if (!pending) return false;
  const steps = stepsOf(paths, pending.id);
  for (let step = pending.step; step < steps.length; step += 1) {
    steps[step]?.();
    afterStep?.(step);
    writeJson(file, { ...pending, step: step + 1 });
  }
  const done: DoneRestore = {
    id: pending.id,
    requestedBy: pending.requestedBy,
    at: new Date().toISOString(),
    recorded: false,
  };
  writeJson(doneFile(paths.coreHome), done);
  rmSync(file, { force: true });
  rmSync(stagingFolder(paths.coreHome, pending.id), { recursive: true, force: true });
  return true;
}

/** The restore applied at this start and not yet written down, once. */
export function takeDoneRestore(coreHome: string): DoneRestore | undefined {
  const done = readJson<DoneRestore>(doneFile(coreHome));
  if (!done || done.recorded) return undefined;
  writeJson(doneFile(coreHome), { ...done, recorded: true });
  return done;
}

/** Forgets what was there before the last restore, a week after it. */
export function removeOldRestoreData(coreHome: string, now: Date) {
  const done = readJson<DoneRestore>(doneFile(coreHome));
  const before = beforeFolder(coreHome);
  if (!done || !statSync(before, { throwIfNoEntry: false })) return;
  if (now.getTime() - Date.parse(done.at) < BEFORE_RESTORE_MS) return;
  rmSync(before, { recursive: true, force: true });
}

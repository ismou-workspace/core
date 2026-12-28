import { mkdir, open, readFile, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createSecretBox } from '@ismou-workspace/server-kit';
import SQLite from 'better-sqlite3';
import {
  APPS_BACKUP_FOLDER,
  type BackupManifest,
  backupName,
  CORE_DATABASE_FILE,
  keyIdOf,
  listBackups,
  MANIFEST_FILE,
  PARTIAL_PREFIX,
  removePartialBackups,
  SEALED_KEYS_FILE,
  STORED_FILES_FOLDER,
} from './backup.store';
import {
  clearCoreSessions,
  copyDatabase,
  isDatabase,
  quickCheck,
  rewriteAppSecrets,
  withDatabase,
} from './backup-databases';
import { keepFile, listFiles, sha256Of, type TreeFile } from './backup-files';

/** An app the core runs, or ran and kept the data of. */
export interface BackupApp {
  appId: string;
  name: string;
  version: string;
  /** The folder of the bundle running, `null` once it is uninstalled. */
  bundle: string | null;
}

export interface BackupInput {
  databasePath: string;
  /** The core's key: the apps' keys are sealed with it. */
  key: Uint8Array;
  target: string;
  /** Where the apps the core runs live; `null` when it runs none. */
  appsFolder: string | null;
  apps: BackupApp[];
  notCovered: BackupManifest['notCovered'];
  coreVersion: string;
}

/** Thrown when the target can't hold the backup. */
export class NotEnoughSpaceError extends Error {
  override readonly name = 'NotEnoughSpaceError';
  readonly needed: number;

  constructor(needed: number) {
    super(`There isn't enough space: ${needed} bytes needed.`);
    this.needed = needed;
  }
}

export interface BackupHooks {
  /** Each app, as its copy starts. */
  onApp?: (name: string) => void;
  freeBytes?: (folder: string) => Promise<number>;
  now?: () => Date;
}

const DATA_FOLDER = 'data';
const KEY_SUFFIX = '.key';
/** Journals of SQLite, beside their database. */
const JOURNAL = /-(wal|shm|journal)$/;
const STORED_FILE_ID = /^[\w-]+$/;

const diskFreeBytes = async (folder: string) => {
  const { bavail, bsize } = await statfs(folder);
  return bavail * bsize;
};

const sizeOf = async (path: string) => (await stat(path).catch(() => undefined))?.size ?? 0;

/** A file's content, `undefined` once it is gone. */
const readFileIfThere = (path: string) =>
  readFile(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });

/** The files of an app's data, told apart. */
async function dataFilesOf(data: string) {
  const files = await listFiles(data);
  const databases: TreeFile[] = [];
  const plain: TreeFile[] = [];
  const keys: TreeFile[] = [];
  for (const file of files) {
    if (file.path.endsWith(KEY_SUFFIX)) keys.push(file);
    else if (await isDatabase(join(data, file.path))) databases.push(file);
    else plain.push(file);
  }
  const journals = new Set(databases.map(({ path }) => path));
  return {
    databases,
    plain: plain.filter(({ path }) => !journals.has(path.replace(JOURNAL, ''))),
    keys,
  };
}

/** Refuses a target that can't take the databases twice over and the files not yet there. */
async function checkSpace(
  { databasePath, target, appsFolder, apps }: BackupInput,
  previous: string | undefined,
  freeBytes: (folder: string) => Promise<number>,
) {
  let databases = (await sizeOf(databasePath)) + (await sizeOf(`${databasePath}-wal`));
  let files = 0;
  for (const { appId } of appsFolder ? apps : []) {
    const data = join(appsFolder as string, appId, DATA_FOLDER);
    const found = await dataFilesOf(data);
    databases += found.databases.reduce((total, { size }) => total + size, 0);
    for (const { path, size } of found.plain) {
      const kept = previous && join(previous, APPS_BACKUP_FOLDER, appId, DATA_FOLDER, path);
      if (!kept || (await sizeOf(kept)) !== size) files += size;
    }
  }
  const needed = databases * 2 + files;
  if (needed > (await freeBytes(target))) throw new NotEnoughSpaceError(needed);
}

/** Puts the stored files beside the copy of the database, linked when the last backup has them. */
async function takeStoredFiles(copy: string, folder: string, previous: string | undefined) {
  const rows = withDatabase(copy, (database) =>
    database.prepare('SELECT id, size FROM stored_files').all(),
  ) as { id: string; size: number }[];
  const files = join(folder, STORED_FILES_FOLDER);
  await mkdir(files, { recursive: true });
  const database = withContentReader(copy);
  try {
    for (const { id, size } of rows) {
      if (!STORED_FILE_ID.test(id)) throw new Error(`A stored file has an odd id: ${id}`);
      const kept = previous && join(previous, STORED_FILES_FOLDER, id);
      // A stored file never changes: its id and size tell it.
      if (kept && (await sizeOf(kept)) === size && (await keepFile(kept, join(files, id), kept))) {
        continue;
      }
      await writeFile(join(files, id), database.content(id));
    }
  } finally {
    database.close();
  }
  return { count: rows.length, bytes: rows.reduce((total, { size }) => total + size, 0) };
}

function withContentReader(path: string) {
  const database = new SQLite(path, { readonly: true });
  const read = database.prepare('SELECT content FROM stored_files WHERE id = ?').pluck();
  return {
    content: (id: string) => read.get(id) as Buffer,
    close: () => database.close(),
  };
}

/**
 * Makes a backup in the target folder: the core's database and stored files, then each app's
 * data and bundle. It is named once whole; a failure leaves nothing.
 */
export async function makeBackup(
  input: BackupInput,
  { onApp, freeBytes = diskFreeBytes, now = () => new Date() }: BackupHooks = {},
): Promise<BackupManifest> {
  const { databasePath, key, target, appsFolder, apps, notCovered, coreVersion } = input;
  await mkdir(target, { recursive: true, mode: 0o700 });
  await removePartialBackups(target);
  const [latest] = await listBackups(target);
  const previous = latest && join(target, latest.id);
  await checkSpace(input, previous, freeBytes);

  const createdAt = now();
  // Two backups within a second: the second takes the next.
  let id = backupName(createdAt);
  for (let later = 1; await stat(join(target, id)).catch(() => undefined); later += 1) {
    id = backupName(new Date(createdAt.getTime() + later * 1000));
  }
  const folder = join(target, `${PARTIAL_PREFIX}${id}`);
  // What it holds is everyone's: no other user of the machine reads it.
  await mkdir(folder, { mode: 0o700 });

  try {
    const databases: BackupManifest['databases'] = [];
    const record = async (path: string) => {
      const full = join(folder, path);
      databases.push({ path, bytes: await sizeOf(full), sha256: await sha256Of(full) });
    };

    const coreCopy = join(folder, CORE_DATABASE_FILE);
    copyDatabase(databasePath, coreCopy, { readonly: true });
    const files = await takeStoredFiles(coreCopy, folder, previous);
    withDatabase(coreCopy, (database) => {
      database.prepare("UPDATE stored_files SET content = x''").run();
      clearCoreSessions(database);
      // Nothing deleted stays in the file.
      database.exec('VACUUM');
      quickCheck(database, CORE_DATABASE_FILE);
    });
    await record(CORE_DATABASE_FILE);

    const secrets = createSecretBox(key);
    const keys: Record<string, string> = {};
    for (const app of appsFolder ? apps : []) {
      onApp?.(app.name);
      const source = join(appsFolder as string, app.appId);
      const data = join(source, DATA_FOLDER);
      const path = `${APPS_BACKUP_FOLDER}/${app.appId}/${DATA_FOLDER}`;
      const kept = previous && join(previous, path);
      const taken = new Map<string, TreeFile>();

      const takePlain = async (found: TreeFile[]) => {
        for (const file of found) {
          const before = taken.get(file.path);
          if (before && before.size === file.size && +before.modifiedAt === +file.modifiedAt) {
            continue;
          }
          const destination = join(folder, path, file.path);
          await rm(destination, { force: true });
          const copied = await keepFile(
            join(data, file.path),
            destination,
            kept && join(kept, file.path),
          );
          if (copied) taken.set(file.path, file);
        }
      };

      // Files, then the databases, then the files again: a file a database names is there.
      const first = await dataFilesOf(data);
      await takePlain(first.plain);
      for (const database of first.databases) {
        const copy = join(folder, path, database.path);
        await mkdir(join(copy, '..'), { recursive: true });
        copyDatabase(join(data, database.path), copy);
        withDatabase(copy, (opened) => {
          rewriteAppSecrets(opened, (value) => secrets.seal(value));
          opened.exec('VACUUM');
          quickCheck(opened, database.path);
        });
        await record(`${path}/${database.path}`);
      }
      const second = await dataFilesOf(data);
      await takePlain(second.plain);
      for (const file of second.keys) {
        const content = await readFileIfThere(join(data, file.path));
        if (content) keys[`${app.appId}/${file.path}`] = content.toString('base64');
      }
      files.count += taken.size;
      for (const { size } of taken.values()) files.bytes += size;

      if (app.bundle) {
        const bundle = join(source, app.bundle);
        const bundlePath = `${APPS_BACKUP_FOLDER}/${app.appId}/${app.bundle}`;
        for (const file of await listFiles(bundle, (name) => name.startsWith('node_modules/'))) {
          const copied = await keepFile(
            join(bundle, file.path),
            join(folder, bundlePath, file.path),
            previous && join(previous, bundlePath, file.path),
          );
          if (!copied) continue;
          files.count += 1;
          files.bytes += file.size;
        }
      }
    }
    await writeFile(join(folder, SEALED_KEYS_FILE), secrets.seal(JSON.stringify(keys)));

    const manifest: BackupManifest = {
      format: 1,
      id,
      createdAt: createdAt.toISOString(),
      finishedAt: now().toISOString(),
      coreVersion,
      keyId: keyIdOf(key),
      databases,
      files,
      apps: apps.map(({ appId, name, version }) => ({ appId, name, version })),
      notCovered,
    };
    const file = await open(join(folder, MANIFEST_FILE), 'w');
    try {
      await file.writeFile(`${JSON.stringify(manifest, null, 2)}\n`);
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(folder, join(target, id));
    return manifest;
  } catch (error) {
    await rm(folder, { recursive: true, force: true });
    throw error;
  }
}

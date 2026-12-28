import { createHash } from 'node:crypto';
import { readFileSync as readStored } from 'node:fs';
import { mkdir, readdir, readFile, rm, statfs, symlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join, normalize, sep } from 'node:path';
import { createSecretBox } from '@ismou-workspace/server-kit';
import {
  APPS_BACKUP_FOLDER,
  type BackupManifest,
  CORE_DATABASE_FILE,
  keyIdOf,
  readManifest,
  SEALED_KEYS_FILE,
  STORED_FILES_FOLDER,
} from './backup.store';
import { NotEnoughSpaceError } from './backup-copy';
import {
  clearCoreSessions,
  copyDatabase,
  isDatabase,
  quickCheck,
  rewriteAppSecrets,
  withDatabase,
} from './backup-databases';
import { keepFile, listFiles, sha256Of } from './backup-files';

/*
 * The first half of a restore, while Ismou runs: the backup is checked and laid out as the data
 * will be, in a folder of its own. Nothing of what runs is touched.
 */

export interface StageInput {
  folder: string;
  id: string;
  staging: string;
  /** The key the backup was made under. */
  key: Uint8Array;
  /** The name the core's database takes (`core.db`). */
  databaseName: string;
  /** Whether the key lives in a file beside the database, which the restore replaces. */
  writeKeyFile: boolean;
  runtimeModules: string;
}

const DATA_FOLDER = 'data';
const BUNDLE_PREFIX = 'bundle-';

/** A path the backup names, refused when it would leave its folder. */
function within(path: string): string {
  const normal = normalize(path);
  if (isAbsolute(normal) || normal === '..' || normal.startsWith(`..${sep}`)) {
    throw new Error(`The backup is damaged: it names ${path}.`);
  }
  return normal;
}

async function checkSpace(manifest: BackupManifest, staging: string) {
  const needed =
    manifest.databases.reduce((total, { bytes }) => total + bytes, 0) + manifest.files.bytes;
  const { bavail, bsize } = await statfs(staging);
  if (needed > bavail * bsize) throw new NotEnoughSpaceError(needed);
}

/** Every database is as it was made: else nothing goes further. */
async function checkDatabases(backup: string, { databases }: BackupManifest) {
  for (const { path, sha256 } of databases) {
    const found = await sha256Of(join(backup, within(path))).catch(() => undefined);
    if (found !== sha256) throw new Error(`The backup is damaged: ${path} has changed.`);
  }
}

/** The core's database with its stored files back in it. */
async function stageCoreDatabase(backup: string, destination: string) {
  copyDatabase(join(backup, CORE_DATABASE_FILE), destination, { readonly: true });
  const rows = withDatabase(destination, (database) =>
    database.prepare('SELECT id, hash FROM stored_files').all(),
  ) as { id: string; hash: string }[];
  withDatabase(destination, (database) => {
    const put = database.prepare('UPDATE stored_files SET content = ? WHERE id = ?');
    database.transaction(() => {
      for (const { id, hash } of rows) {
        const content = readStored(join(backup, STORED_FILES_FOLDER, within(id)));
        if (createHash('sha256').update(content).digest('hex') !== hash) {
          throw new Error(`The backup is damaged: the file ${id} has changed.`);
        }
        put.run(content, id);
      }
    })();
    clearCoreSessions(database);
    quickCheck(database, CORE_DATABASE_FILE);
  });
}

export async function stageRestore({
  folder,
  id,
  staging,
  key,
  databaseName,
  writeKeyFile,
  runtimeModules,
}: StageInput): Promise<BackupManifest> {
  const manifest = await readManifest(folder, id);
  if (!manifest) throw new Error('This backup is no longer there.');
  if (manifest.keyId !== keyIdOf(key)) throw new Error("This key doesn't open this backup.");
  const backup = join(folder, id);
  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { recursive: true, mode: 0o700 });
  try {
    await checkSpace(manifest, staging);
    await checkDatabases(backup, manifest);
    await stageCoreDatabase(backup, join(staging, databaseName));

    const secrets = createSecretBox(key);
    const sealedKeys = await readFile(join(backup, SEALED_KEYS_FILE), 'utf8');
    const opened = secrets.open(sealedKeys);
    if (opened === undefined) throw new Error('The backup is damaged: its keys do not open.');

    const apps = join(staging, APPS_BACKUP_FOLDER);
    await mkdir(apps, { recursive: true });
    const copied = join(backup, APPS_BACKUP_FOLDER);
    for (const appId of await readdir(copied).catch(() => [])) {
      for (const { path } of await listFiles(join(copied, appId))) {
        // A copy, never a link: the app writes in what is restored.
        await keepFile(join(copied, appId, path), join(apps, appId, path));
      }
      const data = join(apps, appId, DATA_FOLDER);
      await mkdir(data, { recursive: true });
      for (const { path } of await listFiles(data)) {
        const file = join(data, path);
        if (!(await isDatabase(file))) continue;
        withDatabase(file, (database) => {
          rewriteAppSecrets(database, (sealed) => {
            const value = secrets.open(sealed);
            if (value === undefined) throw new Error(`The backup is damaged: ${path}.`);
            return value;
          });
          quickCheck(database, path);
        });
      }
      for (const name of await readdir(join(apps, appId))) {
        if (!name.startsWith(BUNDLE_PREFIX)) continue;
        await symlink(runtimeModules, join(apps, appId, name, 'node_modules'), 'junction');
      }
    }

    const keys = JSON.parse(opened) as Record<string, string>;
    for (const [name, content] of Object.entries(keys)) {
      const [appId = '', ...path] = within(name).split(sep);
      const file = join(apps, appId, DATA_FOLDER, ...path);
      await mkdir(join(file, '..'), { recursive: true });
      await writeFile(file, Buffer.from(content, 'base64'), { mode: 0o600 });
    }
    if (writeKeyFile) {
      await writeFile(
        join(staging, `${databaseName}.key`),
        `${Buffer.from(key).toString('base64url')}\n`,
        {
          mode: 0o600,
        },
      );
    }
    return manifest;
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
}

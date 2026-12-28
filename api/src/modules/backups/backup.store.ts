import { createHash } from 'node:crypto';
import { readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { AppIdSchema, Sha256Schema, VersionSchema } from '@ismou-workspace/contracts';
import { z } from 'zod';

/*
 * The backups folder: one folder a backup, named after its time, holding `manifest.json`,
 * `core.db` (its stored files taken out), `files/`, `apps/` and `keys.sealed`. It is written as
 * `.partial-<name>` and renamed once whole.
 */

export const MANIFEST_FILE = 'manifest.json';
export const CORE_DATABASE_FILE = 'core.db';
export const STORED_FILES_FOLDER = 'files';
export const APPS_BACKUP_FOLDER = 'apps';
/** The apps' key files, sealed with the core's key. */
export const SEALED_KEYS_FILE = 'keys.sealed';
export const PARTIAL_PREFIX = '.partial-';

export const BackupManifestSchema = z.object({
  format: z.literal(1),
  id: z.string(),
  createdAt: z.iso.datetime(),
  finishedAt: z.iso.datetime(),
  coreVersion: VersionSchema,
  /** The first 16 hex characters of the key's SHA-256. */
  keyId: z.string(),
  databases: z.array(z.object({ path: z.string(), bytes: z.number(), sha256: Sha256Schema })),
  /** Every other file: the stored ones and the apps'. */
  files: z.object({ count: z.number(), bytes: z.number() }),
  apps: z.array(z.object({ appId: AppIdSchema, name: z.string(), version: z.string() })),
  notCovered: z.array(z.object({ appId: AppIdSchema, name: z.string(), url: z.url() })),
});

export type BackupManifest = z.infer<typeof BackupManifestSchema>;

export const keyIdOf = (key: Uint8Array) =>
  createHash('sha256').update(key).digest('hex').slice(0, 16);

/** `2026-05-01T03-00-00Z`: a name every system takes. */
export const backupName = (date: Date) =>
  date
    .toISOString()
    .replace(/\.\d+Z$/, 'Z')
    .replaceAll(':', '-');

const NAME = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/;

export async function readManifest(
  folder: string,
  id: string,
): Promise<BackupManifest | undefined> {
  if (!NAME.test(id)) return undefined;
  try {
    const text = await readFile(join(folder, id, MANIFEST_FILE), 'utf8');
    const manifest = BackupManifestSchema.safeParse(JSON.parse(text));
    return manifest.success && manifest.data.id === id ? manifest.data : undefined;
  } catch {
    return undefined;
  }
}

/** The whole backups of a folder, the latest first; none when it isn't there. */
export async function listBackups(folder: string): Promise<BackupManifest[]> {
  const names = await readdir(folder).catch(() => []);
  const manifests = await Promise.all(names.map((name) => readManifest(folder, name)));
  return manifests
    .filter((manifest) => manifest !== undefined)
    .sort((one, other) => other.id.localeCompare(one.id));
}

/** Removes what an interrupted backup left. */
export async function removePartialBackups(folder: string) {
  const names = await readdir(folder).catch(() => []);
  await Promise.all(
    names
      .filter((name) => name.startsWith(PARTIAL_PREFIX))
      .map((name) => rm(join(folder, name), { recursive: true, force: true })),
  );
}

export const KEPT_DAYS = { week: 7, month: 31, year: 366 } as const;
export type BackupKeep = keyof typeof KEPT_DAYS;
/** However old, this many stay. */
const ALWAYS_KEPT = 3;

/** Removes the backups older than asked, but never the last three. */
export async function pruneBackups(folder: string, keep: BackupKeep, now: Date) {
  const oldest = now.getTime() - KEPT_DAYS[keep] * 24 * 60 * 60 * 1000;
  const old = (await listBackups(folder))
    .slice(ALWAYS_KEPT)
    .filter(({ createdAt }) => Date.parse(createdAt) < oldest);
  for (const { id } of old) await rm(join(folder, id), { recursive: true, force: true });
}

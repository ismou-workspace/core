import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import SQLite from 'better-sqlite3';
import { openCoreDatabase } from '../../src/database/core-database';
import type { BackupInput } from '../../src/modules/backups/backup-copy';
import { createStoredFileRepository } from '../../src/modules/storage/stored-file.repository';
import { TEST_DATABASE_CONFIG } from './test-core';

/* An instance on disk, small: a core's database with files, and one app it runs. */

export const APP_SECRET = 'the-private-part-of-the-app-key';
export const APP_KEY_FILE = 'bm90LWEtcmVhbC1rZXktYnV0LW5ldmVyLWluLWNsZWFy';

export function createBackupData() {
  const root = mkdtempSync(join(tmpdir(), 'ismou-backup-'));
  const databasePath = join(root, 'data', 'core.db');
  const { database, close } = openCoreDatabase({ ...TEST_DATABASE_CONFIG, databasePath });
  const files = createStoredFileRepository(database);
  const store = (content: string) =>
    files.create({
      owner: 'notes',
      visibility: 'private',
      contentType: 'text/plain',
      content: Buffer.from(content),
    });

  const appsFolder = join(root, 'data', 'apps');
  const data = join(appsFolder, 'notes', 'data');
  const bundle = join(appsFolder, 'notes', 'bundle-0123');
  mkdirSync(join(data, 'emails'), { recursive: true });
  mkdirSync(join(bundle, 'dist'), { recursive: true });
  writeFileSync(join(data, 'emails', 'first.eml'), 'Hello');
  writeFileSync(join(data, 'notes.db.key'), `${APP_KEY_FILE}\n`);
  writeFileSync(join(bundle, 'dist', 'server.mjs'), '// the app');
  symlinkSync(root, join(bundle, 'node_modules'), 'junction');
  const app = new SQLite(join(data, 'notes.db'));
  app.pragma('journal_mode = WAL');
  app.exec(`
    CREATE TABLE notes (text TEXT);
    CREATE TABLE app_keys (kid TEXT PRIMARY KEY, private_jwk TEXT NOT NULL);
    CREATE TABLE app_sessions (access_token TEXT);
    INSERT INTO notes VALUES ('milk');
    INSERT INTO app_sessions VALUES ('a-live-access-token');
  `);
  app.prepare('INSERT INTO app_keys VALUES (?, ?)').run('one', JSON.stringify({ d: APP_SECRET }));

  const key = randomBytes(32);
  const input: BackupInput = {
    databasePath,
    key,
    target: join(root, 'backups'),
    appsFolder,
    apps: [{ appId: 'notes', name: 'Notes', version: '1.0.0', bundle: 'bundle-0123' }],
    notCovered: [{ appId: 'mail', name: 'Mail', url: 'https://mail.example.com' }],
    coreVersion: '1.0.0',
  };
  return {
    root,
    data,
    databasePath,
    database,
    files,
    store,
    app,
    key,
    input,
    close() {
      app.close();
      close();
      rmSync(root, { recursive: true, force: true });
    },
  };
}

export type BackupData = ReturnType<typeof createBackupData>;

/** Every byte of every file under `folder`, to look for what mustn't be there. */
export async function bytesOf(folder: string): Promise<Buffer> {
  const entries = await readdir(folder, { withFileTypes: true, recursive: true });
  return Buffer.concat(
    entries
      .filter((entry) => entry.isFile())
      .map(({ parentPath, name }) => readFileSync(join(parentPath, name))),
  );
}

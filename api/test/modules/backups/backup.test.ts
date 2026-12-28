import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { createSecretBox } from '@ismou-workspace/server-kit';
import SQLite from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runInWorker } from '../../../src/modules/backups/backup.runner';
import {
  backupName,
  listBackups,
  pruneBackups,
  removePartialBackups,
} from '../../../src/modules/backups/backup.store';
import { makeBackup, NotEnoughSpaceError } from '../../../src/modules/backups/backup-copy';
import { createOidcSecretRepository } from '../../../src/modules/oidc/oidc-secret.repository';
import {
  APP_KEY_FILE,
  APP_SECRET,
  type BackupData,
  bytesOf,
  createBackupData,
} from '../../support/backup-data';

let data: BackupData;

beforeEach(() => {
  data = createBackupData();
});
afterEach(() => data.close());

const open = (path: string) => new SQLite(path, { readonly: true });
const at = (hours: number) => () => new Date(Date.UTC(2026, 4, 1, hours));

describe('a backup', () => {
  it('takes the database, each stored file, and each app’s data and bundle', async () => {
    const file = data.store('the file');

    const manifest = await makeBackup(data.input);

    const folder = join(data.input.target, manifest.id);
    expect(readFileSync(join(folder, 'files', file.id), 'utf8')).toBe('the file');
    const core = open(join(folder, 'core.db'));
    expect(core.prepare('SELECT length(content) AS size FROM stored_files').get()).toEqual({
      size: 0,
    });
    core.close();
    const app = open(join(folder, 'apps/notes/data/notes.db'));
    expect(app.prepare('SELECT text FROM notes').all()).toEqual([{ text: 'milk' }]);
    expect(app.prepare('SELECT * FROM app_sessions').all()).toEqual([]);
    app.close();
    expect(readFileSync(join(folder, 'apps/notes/data/emails/first.eml'), 'utf8')).toBe('Hello');
    expect(existsSync(join(folder, 'apps/notes/bundle-0123/dist/server.mjs'))).toBe(true);
    expect(existsSync(join(folder, 'apps/notes/bundle-0123/node_modules'))).toBe(false);
    expect(manifest).toMatchObject({
      apps: [{ appId: 'notes', name: 'Notes', version: '1.0.0' }],
      notCovered: [{ name: 'Mail' }],
      databases: [{ path: 'core.db' }, { path: 'apps/notes/data/notes.db' }],
      files: { count: 3 },
    });
    expect(await listBackups(data.input.target)).toEqual([manifest]);
  });

  it('holds no key as it is, and no session', async () => {
    const signing = createOidcSecretRepository(data.database, createSecretBox(data.key));
    signing.findOrCreate('jwks', () => ({ keys: [{ d: 'the-core-signing-key' }] }));

    const manifest = await makeBackup(data.input);

    const bytes = await bytesOf(join(data.input.target, manifest.id));
    for (const secret of [
      data.key.toString('base64url'),
      data.key.toString('base64'),
      APP_KEY_FILE,
      Buffer.from(`${APP_KEY_FILE}\n`).toString('base64'),
      APP_SECRET,
      'the-core-signing-key',
      'a-live-access-token',
    ]) {
      expect(bytes.includes(secret), secret).toBe(false);
    }
    expect(bytes.includes(data.key)).toBe(false);
  });

  it('links the files the last one has, and keeps in it what was deleted since', async () => {
    const kept = data.store('kept');
    const gone = data.store('gone');
    const first = await makeBackup(data.input, { now: at(1) });
    data.files.delete(gone.id);

    const second = await makeBackup(data.input, { now: at(2) });

    const inode = (id: string, path: string) => statSync(join(data.input.target, id, path)).ino;
    for (const path of [`files/${kept.id}`, 'apps/notes/data/emails/first.eml']) {
      expect(inode(second.id, path)).toBe(inode(first.id, path));
    }
    expect(existsSync(join(data.input.target, second.id, 'files', gone.id))).toBe(false);
    expect(readFileSync(join(data.input.target, first.id, 'files', gone.id), 'utf8')).toBe('gone');
  });

  it('is whole while rows are written, in its worker thread', { timeout: 30_000 }, async () => {
    data.app.exec('CREATE TABLE busy (n INTEGER, filler TEXT)');
    const insert = data.app.prepare('INSERT INTO busy VALUES (?, ?)');
    let written = 0;
    const writing = setInterval(() => {
      for (let index = 0; index < 10; index += 1) {
        written += 1;
        insert.run(written, 'x'.repeat(500));
      }
      data.store(`file ${written}`);
    }, 5);

    const manifest = await runInWorker({ kind: 'backup', input: data.input }, () => {}).finally(
      () => clearInterval(writing),
    );

    expect(written).toBeGreaterThan(0);
    for (const { path } of manifest.databases) {
      const copy = open(join(data.input.target, manifest.id, path));
      expect(copy.pragma('quick_check', { simple: true })).toBe('ok');
      copy.close();
    }
  });

  it('leaves nothing when the disk is full, or when it is killed', {
    timeout: 30_000,
  }, async () => {
    await expect(makeBackup(data.input, { freeBytes: async () => 10 })).rejects.toThrow(
      NotEnoughSpaceError,
    );
    await expect(
      makeBackup(data.input, {
        onApp: () => {
          throw new Error('ENOSPC');
        },
      }),
    ).rejects.toThrow('ENOSPC');
    expect(readdirSync(data.input.target)).toEqual([]);

    writeFileSync(join(data.data, 'large.bin'), Buffer.alloc(64 * 1024 * 1024, 1));
    const killed = new AbortController();
    await expect(
      runInWorker({ kind: 'backup', input: data.input }, () => killed.abort(), killed.signal),
    ).rejects.toThrow();

    expect(await listBackups(data.input.target)).toEqual([]);
    await removePartialBackups(data.input.target);
    expect(readdirSync(data.input.target)).toEqual([]);
  });
});

describe('retention', () => {
  it('removes what is older than asked, but never the last three', async () => {
    const manifest = await makeBackup(data.input, { now: at(0) });
    const template = readFileSync(join(data.input.target, manifest.id, 'manifest.json'), 'utf8');
    rmSync(join(data.input.target, manifest.id), { recursive: true });
    for (const day of [1, 2, 3, 4, 20]) {
      const date = new Date(Date.UTC(2026, 0, day));
      const id = backupName(date);
      mkdirSync(join(data.input.target, id));
      writeFileSync(
        join(data.input.target, id, 'manifest.json'),
        JSON.stringify({ ...JSON.parse(template), id, createdAt: date.toISOString() }),
      );
    }

    await pruneBackups(data.input.target, 'week', new Date(Date.UTC(2026, 2, 1)));

    expect((await listBackups(data.input.target)).map(({ id }) => id.slice(0, 10))).toEqual([
      '2026-01-20',
      '2026-01-04',
      '2026-01-03',
    ]);
  });
});

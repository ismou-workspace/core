import { randomBytes } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { createSecretBox } from '@ismou-workspace/server-kit';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import SQLite from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runBackupTask } from '../../../src/modules/backups/backup.task';
import { makeBackup } from '../../../src/modules/backups/backup-copy';
import {
  applyPendingRestore,
  markStaged,
  stagingFolder,
} from '../../../src/modules/backups/backup-restore';
import { stageRestore } from '../../../src/modules/backups/backup-stage';
import {
  APP_KEY_FILE,
  APP_SECRET,
  type BackupData,
  createBackupData,
} from '../../support/backup-data';
import { act, pageOf } from '../../support/core-settings';
import {
  register,
  startTestCore,
  TEST_PASSWORD,
  type TestCore,
  type TestCoreOptions,
} from '../../support/test-core';

let data: BackupData;
beforeEach(() => {
  data = createBackupData();
});
afterEach(() => data.close());

const paths = () => ({
  databasePath: data.databasePath,
  coreHome: join(data.root, 'core'),
  appsFolder: data.input.appsFolder,
});

const stage = (id: string, overrides: Partial<Parameters<typeof stageRestore>[0]> = {}) =>
  stageRestore({
    folder: data.input.target,
    id,
    staging: stagingFolder(paths().coreHome, id),
    key: data.key,
    databaseName: 'core.db',
    writeKeyFile: true,
    runtimeModules: data.root,
    ...overrides,
  });

const texts = (database: string) => {
  const opened = new SQLite(database, { readonly: true });
  const rows = opened.prepare('SELECT text FROM notes').all() as { text: string }[];
  opened.close();
  return rows.map(({ text }) => text);
};

describe('staging a restore', () => {
  it('lays the data out as it was, keys and secrets back, sessions gone', async () => {
    const file = data.store('the file');
    const { id } = await makeBackup(data.input);
    const staging = stagingFolder(paths().coreHome, id);

    await stage(id);

    const core = new SQLite(join(staging, 'core.db'), { readonly: true });
    const stored = core.prepare('SELECT content FROM stored_files WHERE id = ?').get(file.id);
    expect((stored as { content: Buffer }).content.toString()).toBe('the file');
    core.close();
    const app = join(staging, 'apps', 'notes');
    const database = new SQLite(join(app, 'data', 'notes.db'), { readonly: true });
    expect(database.prepare('SELECT private_jwk AS jwk FROM app_keys').get()).toEqual({
      jwk: JSON.stringify({ d: APP_SECRET }),
    });
    database.close();
    expect(readFileSync(join(app, 'data', 'notes.db.key'), 'utf8')).toBe(`${APP_KEY_FILE}\n`);
    expect(lstatSync(join(app, 'bundle-0123', 'node_modules')).isSymbolicLink()).toBe(true);
    expect(readFileSync(join(staging, 'core.db.key'), 'utf8').trim()).toBe(
      data.key.toString('base64url'),
    );
  });

  it('refuses a damaged backup, and another key, leaving nothing', async () => {
    const { id } = await makeBackup(data.input);
    await expect(stage(id, { key: randomBytes(32) })).rejects.toThrow("doesn't open");

    writeFileSync(join(data.input.target, id, 'apps/notes/data/notes.db'), 'damaged');

    await expect(stage(id)).rejects.toThrow('has changed');
    expect(existsSync(stagingFolder(paths().coreHome, id))).toBe(false);
    expect(texts(join(data.data, 'notes.db'))).toEqual(['milk']);
  });

  it('refuses a stored file that changed', async () => {
    const file = data.store('the file');
    const { id } = await makeBackup(data.input);
    writeFileSync(join(data.input.target, id, 'files', file.id), 'another');

    await expect(stage(id)).rejects.toThrow('has changed');
  });
});

describe('applying a restore', () => {
  /** One rename or the clearing of what was kept: see `applyPendingRestore`. */
  const STEPS = 9;

  it.each([...Array(STEPS).keys()])('resumes after a stop at step %i', async (stopAt) => {
    const { id } = await makeBackup(data.input);
    data.app.exec("INSERT INTO notes VALUES ('added since')");
    data.app.close();
    await stage(id);
    markStaged(paths().coreHome, { id, requestedBy: null });
    writeFileSync(`${data.databasePath}-wal`, '');

    expect(() =>
      applyPendingRestore(paths(), {
        afterStep: (step) => {
          if (step === stopAt) throw new Error('Stopped.');
        },
      }),
    ).toThrow('Stopped.');
    expect(applyPendingRestore(paths())).toBe(true);

    expect(texts(join(data.data, 'notes.db'))).toEqual(['milk']);
    expect(texts(join(paths().coreHome, 'before-restore/apps/notes/data/notes.db'))).toEqual([
      'milk',
      'added since',
    ]);
    expect(readFileSync(`${data.databasePath}.key`, 'utf8').trim()).toBe(
      data.key.toString('base64url'),
    );
    expect(existsSync(join(paths().coreHome, 'before-restore/core.db'))).toBe(true);
    expect(existsSync(stagingFolder(paths().coreHome, id))).toBe(false);
    expect(applyPendingRestore(paths())).toBe(false);
  });
});

describe('restoring without the launcher', () => {
  it('is refused: it is done by hand', async () => {
    const core = await startTestCore({
      config: { databasePath: data.databasePath, backupFolder: data.input.target },
    });

    await expect(core.backups.restore('2026-01-01T00-00-00Z', null)).rejects.toThrow('no-launcher');

    await core.close();
  });
});

describe('restoring from Settings', () => {
  let core: TestCore | undefined;
  let ada: TestBrowser;
  const restart = vi.fn();

  const start = (key: Uint8Array, options: TestCoreOptions = {}) =>
    startTestCore({
      config: {
        version: '1.0.0',
        databasePath: data.databasePath,
        backupFolder: data.input.target,
        apps: {
          folder: data.input.appsFolder as string,
          runtimeModules: data.root,
          sandbox: false,
        },
        updates: { home: paths().coreHome, releasesUrl: 'https://releases.test', launcher: true },
      },
      key,
      backupRunner: runBackupTask,
      restart,
      launcher: { send: () => {} },
      supervisor: { start: async () => {}, stop: async () => {}, status: () => undefined },
      ...options,
    });

  const backUp = async () => {
    await act(core as TestCore, ada, 'administration', 'back-up');
    await vi.waitFor(() => expect((core as TestCore).backups.running()).toBeNull());
    const [latest] = await (core as TestCore).backups.list();
    return latest?.id as string;
  };

  const restore = (id: string, key?: string) => {
    const form = new FormData();
    form.set('call', JSON.stringify({ input: {}, in: { list: 'backups', item: id } }));
    if (key) form.set('file:key', new File([key], 'ismou.key'));
    return ada.request(
      (core as TestCore).api('/api/settings/core/administration/actions/restore'),
      {
        method: 'POST',
        body: form,
      },
    );
  };

  beforeEach(async () => {
    restart.mockReset();
    data.app.close();
    core = await start(data.key);
    ada = createTestBrowser();
    await register(core, ada, 'ada@example.com');
  });
  afterEach(async () => {
    await core?.close();
    core = undefined;
  });

  const signIn = (email: string) =>
    createTestBrowser().sendJson((core as TestCore).api(CORE_WEB_API_PATHS.sessions), {
      email,
      password: TEST_PASSWORD,
    });

  it('comes back as it was, signed out, its sealed secrets still opening', async () => {
    const sealed = createSecretBox(data.key).seal('an app password');
    const app = new SQLite(join(data.data, 'notes.db'));
    app.exec(`INSERT INTO notes VALUES ('${sealed}')`);
    app.close();
    const id = await backUp();
    await register(core as TestCore, createTestBrowser(), 'grace@example.com');

    expect((await restore(id)).status).toBe(200);
    await vi.waitFor(() => expect(restart).toHaveBeenCalled());
    await core?.close();
    expect(applyPendingRestore(paths())).toBe(true);
    core = await start(data.key);

    expect((await signIn('grace@example.com')).status).toBe(401);
    expect((await signIn('ada@example.com')).status).toBe(200);
    const dead = await ada.request(core.api('/api/settings'));
    expect(dead.status).toBe(401);
    const [, secret] = texts(join(data.data, 'notes.db'));
    expect(createSecretBox(data.key).open(secret ?? '')).toBe('an app password');
  });

  it('asks for the key of a backup made under another, and takes only that one', async () => {
    const id = await backUp();
    await core?.close();
    const newKey = randomBytes(32);
    core = await start(newKey);
    ada = createTestBrowser();
    await ada.sendJson(core.api(CORE_WEB_API_PATHS.sessions), {
      email: 'ada@example.com',
      password: TEST_PASSWORD,
    });
    const page = await pageOf(core, ada, 'administration', 'backup');

    expect(JSON.stringify(page)).toContain('This backup needs another server key');
    expect((await restore(id)).status).toBe(422);
    expect((await restore(id, randomBytes(32).toString('base64url'))).status).toBe(422);
    expect((await restore(id, `${data.key.toString('base64url')}\n`)).status).toBe(200);
    await vi.waitFor(() => expect(restart).toHaveBeenCalled());
  });

  it('refuses a backup of a newer Ismou', async () => {
    const id = await backUp();
    const file = join(data.input.target, id, 'manifest.json');
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    writeFileSync(file, JSON.stringify({ ...manifest, coreVersion: '2.0.0' }));

    expect((await restore(id)).status).toBe(409);
  });

  it('says why a staging failed, and takes backups again', async () => {
    const id = await backUp();
    writeFileSync(join(data.input.target, id, 'core.db'), 'damaged');

    await restore(id);

    await vi.waitFor(async () =>
      expect(
        JSON.stringify(await pageOf(core as TestCore, ada, 'administration', 'backup')),
      ).toContain('Nothing was changed'),
    );
    expect(restart).not.toHaveBeenCalled();
    expect(core?.backups.busy()).toBe(false);
  });
});

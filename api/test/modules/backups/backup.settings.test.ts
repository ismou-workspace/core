import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runBackupTask } from '../../../src/modules/backups/backup.task';
import { act, pageOf, readPage, save } from '../../support/core-settings';
import { register, startTestCore, TEST_PASSWORD, type TestCore } from '../../support/test-core';

const KEY = Buffer.alloc(32, 7);

let folder: string;
let core: TestCore;
let ada: TestBrowser;

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'ismou-backup-page-'));
  core = await startTestCore({
    config: { databasePath: join(folder, 'core.db'), backupFolder: join(folder, 'backups') },
    key: KEY,
    backupRunner: runBackupTask,
  });
  ada = createTestBrowser();
  await register(core, ada, 'ada@example.com');
});

afterEach(async () => {
  await core.close();
  rmSync(folder, { recursive: true, force: true });
});

const page = () => pageOf(core, ada, 'administration', 'backup');

describe('the backup page', () => {
  it('backs up now, and says what it holds', async () => {
    expect(JSON.stringify(await page())).toContain('No backup yet');

    const answer = await act(core, ada, 'administration', 'back-up');

    expect(await answer.json()).toEqual({ message: 'Backup started. You can keep working' });
    await vi.waitFor(async () => expect(JSON.stringify(await page())).toContain(', verified'));
  });

  it('keeps the schedule and the location, refusing a folder it can’t write in', async () => {
    await save(core, ada, 'administration', 'backup', { frequency: 'weekly' });
    const refused = await save(core, ada, 'administration', 'backup', {
      location: '/proc/nowhere',
    });
    await save(core, ada, 'administration', 'backup', { location: join(folder, 'other') });

    expect(refused.status).toBe(422);
    const shown = JSON.stringify(await page());
    expect(shown).toContain('"value":"weekly"');
    expect(shown).toContain(join(folder, 'other'));
  });

  it('gives the server key for the password only', async () => {
    const without = await act(core, ada, 'administration', 'server-key');
    const given = await act(core, ada, 'administration', 'server-key', {
      password: TEST_PASSWORD,
    });

    expect(without.status).toBe(403);
    expect(given.headers.get('content-disposition')).toContain('ismou.key');
    expect(await given.text()).toBe(`${KEY.toString('base64url')}\n`);
  });

  it('is for those who manage apps', async () => {
    const grace = createTestBrowser();
    await register(core, grace, 'grace@example.com');

    expect((await readPage(core, grace, 'administration', 'backup')).status).toBe(403);
  });
});

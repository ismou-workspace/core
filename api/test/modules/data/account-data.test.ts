import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SettingsAction, SettingsResult } from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import type { ExportFile } from '@ismou-workspace/server-kit';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, listOf, pageOf } from '../../support/core-settings';
import { SAMPLE_MANIFEST, startTestApp, type TestApp } from '../../support/test-app';
import {
  enrollApp,
  register,
  signInToApp,
  startTestCore,
  type TestCore,
} from '../../support/test-core';

type AccountData = NonNullable<Parameters<typeof startTestApp>[1]>['accountData'];

let core: TestCore;
let ada: TestBrowser;
let apps: TestApp[];
let folder: string;

beforeEach(async () => {
  core = await startTestCore();
  ada = createTestBrowser();
  apps = [];
  folder = mkdtempSync(join(tmpdir(), 'ismou-export-'));
  await register(core, ada, 'ada@example.com');
});

afterEach(async () => {
  for (const app of apps) await app.close().catch(() => {});
  await core.close();
  rmSync(folder, { recursive: true, force: true });
});

/** An enrolled app Ada opened. */
async function startApp(id: string, name: string, accountData: AccountData) {
  const app = await startTestApp(core.url, {
    manifest: { ...SAMPLE_MANIFEST, id, name, permissions: ['account:read'], types: [] },
    accountData,
  });
  apps.push(app);
  await enrollApp(core, ada, app);
  await signInToApp(ada, app);
  return app;
}

const file = (path: string, text: string): ExportFile => ({
  path,
  modifiedAt: new Date('2026-05-01T12:00:00Z'),
  size: Buffer.byteLength(text),
  content: text,
});

const download = () => ada.request(core.api(CORE_WEB_API_PATHS.accountExport));

/** The archive, checked by another tool. */
async function archive() {
  const response = await download();
  expect(response.status).toBe(200);
  const path = join(folder, 'export.zip');
  writeFileSync(path, Buffer.from(await response.arrayBuffer()));
  execFileSync('unzip', ['-tqq', path]);
  return {
    names: execFileSync('unzip', ['-Z1', path], { encoding: 'utf8' }).trim().split('\n'),
    read: (name: string) => execFileSync('unzip', ['-p', path, name], { encoding: 'utf8' }),
  };
}

const storage = () => pageOf(core, ada, 'account', 'storage');

describe('the export of an account', () => {
  it('holds the profile, the picture and each app’s files in its folder', async () => {
    await startApp('notes', 'Notes', {
      export: async function* () {
        yield file('Lists/milk.md', 'milk');
        yield file('Lists/milk.md', 'more milk');
        yield file('lists/Milk.md', 'oat milk');
      },
    });
    await startApp('mail', 'Ismou', {
      export: async function* () {
        yield file('account.json', 'mine');
      },
    });

    const { names, read } = await archive();

    expect(names).toEqual([
      'Ismou/account.json',
      'Ismou/photo.png',
      'Notes/Lists/milk.md',
      'Notes/Lists/milk (2).md',
      'Notes/lists/Milk (3).md',
      'Ismou (2)/account.json',
    ]);
    expect(read('Notes/Lists/milk (2).md')).toBe('more milk');
    expect(JSON.parse(read('Ismou/account.json'))).toMatchObject({
      email: 'ada@example.com',
      preferences: { locale: 'en' },
    });
  });

  it('keeps what an app gave before it stopped, says so, and goes on', async () => {
    await startApp('notes', 'Notes', {
      export: async function* () {
        yield file('whole.md', 'whole');
        yield {
          ...file('cut.md', 'cut short'),
          content: (async function* () {
            yield Buffer.from('cut');
            // What was sent has left by the time it fails.
            await new Promise((resolve) => setTimeout(resolve, 200));
            throw new Error('The disk went away.');
          })(),
        };
      },
    });
    const gone = await startApp('mail', 'Mail', { export: async function* () {} });
    await gone.close();
    await startApp('drive', 'Drive', {
      export: async function* () {
        yield file('photo.txt', 'sea');
      },
    });

    const { names, read } = await archive();

    expect(names).toContain('Notes/whole.md');
    expect(read('Notes/NOT EXPORTED.txt')).toContain("Notes didn't give all of its data");
    expect(names).toContain('Mail/NOT EXPORTED.txt');
    expect(read('Drive/photo.txt')).toBe('sea');
  });

  it('runs once at a time, and only for the account’s own browser', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await startApp('notes', 'Notes', {
      export: async function* () {
        await held;
        yield file('a.md', 'a');
      },
    });

    const first = await download();
    const second = await download();
    const action = await act(core, ada, 'account', 'export');

    expect(second.status).toBe(409);
    expect(action.status).toBe(409);
    expect((await createTestBrowser().request(core.api('/api/account/export'))).status).toBe(401);
    release();
    await first.arrayBuffer();
    const again = (await (await act(core, ada, 'account', 'export')).json()) as SettingsResult;
    expect(again.open).toBe(CORE_WEB_API_PATHS.accountExport);
  });
});

describe('storage', () => {
  it('adds up what the apps hold, and marks the sum when one doesn’t say', async () => {
    await startApp('notes', 'Notes', {
      usage: async () => ({ bytes: 2_500_000, trashBytes: 0 }),
    });
    const gone = await startApp('mail', 'Mail', {
      usage: async () => ({ bytes: 1, trashBytes: 0 }),
    });
    await gone.close();

    const page = await storage();

    expect(listOf(page, 'apps')).toMatchObject([
      { title: 'Notes', description: '2.5 MB' },
      { title: 'Mail', description: 'Not available' },
    ]);
    expect(page.blocks[0]).toMatchObject({ block: 'meter', value: 2_500_000 });
    expect((page.blocks[0] as { text: string }).text).toMatch(/^At least 2\.5 MB of /);
  });

  it('empties every trash that holds something, naming an app that fails', async () => {
    const emptied: string[] = [];
    const trashOf = (id: string, trashBytes: number, fails = false): AccountData => ({
      usage: async () => ({ bytes: trashBytes, trashBytes }),
      emptyTrash: async () => {
        emptied.push(id);
        if (fails) throw new Error('Not now.');
        return { items: 1, bytes: trashBytes };
      },
    });
    await startApp('notes', 'Notes', trashOf('notes', 1_500));
    await startApp('mail', 'Mail', trashOf('mail', 0));
    await startApp('drive', 'Drive', trashOf('drive', 10, true));

    const [action] = (await storage()).actions as SettingsAction[];
    const answer = await act(core, ada, 'account', 'empty-trash');

    expect(action?.confirm?.text).toContain('Notes and Drive');
    expect(emptied).toEqual(['notes', 'drive']);
    expect(await answer.json()).toEqual({ message: "1.5 kB freed. Drive didn't answer." });
  });

  it('says what an app takes on the server, on its page', async () => {
    await startApp('notes', 'Notes', {});

    const page = await pageOf(core, ada, 'administration', 'app', 'notes');

    expect(JSON.stringify(page)).toContain('"id":"space","label":"Space used","value":"0 bytes"');
  });

  it('asks nothing of an app the account never opened', async () => {
    const app = await startTestApp(core.url, {
      accountData: {
        usage: async () => {
          throw new Error('Asked.');
        },
      },
      manifest: { ...SAMPLE_MANIFEST, types: [], permissions: ['account:read'] },
    });
    apps.push(app);
    await enrollApp(core, ada, app);

    expect(listOf(await storage(), 'apps')).toEqual([]);
  });
});

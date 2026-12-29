import { CORE_SETTINGS_PATHS, fillPath, type SettingsPage } from '@ismou-workspace/contracts';
import { CORE_SETTINGS_APP_ID, type NativeClientManifest } from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  enrollNativeClient,
  listOf,
  pageOf,
  readPage,
  removeApp,
  removeNativeClient,
  setPermissions,
} from '../../../support/core-settings';
import { SAMPLE_MANIFEST, startTestApp, type TestApp } from '../../../support/test-app';
import { enrollApp, register, startTestCore, type TestCore } from '../../../support/test-core';

const CLIENT: NativeClientManifest = {
  kind: 'native',
  id: 'notes-phone',
  name: 'Notes phone',
  permissions: ['directory:read'],
  redirectUris: ['net.ismou.test:/oauth'],
};

let core: TestCore;
let apps: TestApp[];
let admin: TestBrowser;

beforeEach(async () => {
  core = await startTestCore();
  apps = [];
  admin = createTestBrowser();
  await register(core, admin, 'ada@example.com');
});

afterEach(async () => {
  for (const app of apps) await app.close();
  await core.close();
});

/** Enrolls a sample app called `name`. */
async function enroll(name: string) {
  const app = await startTestApp(core.url, {
    manifest: { ...SAMPLE_MANIFEST, id: name.toLowerCase(), name },
  });
  apps.push(app);
  await enrollApp(core, admin, app);
}

const titles = async () =>
  listOf(await pageOf(core, admin, 'administration', 'apps'), 'apps').map(({ title }) => title);

const actionIds = (page: SettingsPage) =>
  page.blocks.flatMap((block) =>
    block.block === 'section' ? (block.actions ?? []).map(({ id }) => id) : [],
  );

describe('the apps pages', () => {
  it('order the apps everywhere', async () => {
    await enroll('Zebra');
    await enroll('Alpha');
    expect(await titles()).toEqual(['Zebra', 'Alpha']);

    const url = core.api(
      fillPath(CORE_SETTINGS_PATHS.listOrder, {
        appId: CORE_SETTINGS_APP_ID,
        scope: 'administration',
        page: 'apps',
        list: 'apps',
      }),
    );
    const response = await admin.sendJson(url, { items: ['alpha', 'zebra'] }, 'PUT');

    expect(response.status).toBe(200);
    expect(await titles()).toEqual(['Alpha', 'Zebra']);
  });

  it('let the switcher be dragged, for everyone', async () => {
    await enroll('Zebra');
    await enroll('Alpha');
    const page = await pageOf(core, admin, 'administration', 'apps');
    expect(
      page.blocks.find((block) => block.block === 'list' && block.id === 'apps'),
    ).toMatchObject({ reorder: true });

    const url = core.api(
      fillPath(CORE_SETTINGS_PATHS.listOrder, {
        appId: CORE_SETTINGS_APP_ID,
        scope: 'administration',
        page: 'apps',
        list: 'apps',
      }),
    );
    const response = await admin.sendJson(url, { items: ['alpha', 'zebra'] }, 'PUT');

    expect(response.status).toBe(200);
    expect(await titles()).toEqual(['Alpha', 'Zebra']);
  });

  it('keep the place of an app enrolled again', async () => {
    await enroll('Zebra');
    await enroll('Alpha');
    const url = core.api(
      fillPath(CORE_SETTINGS_PATHS.listOrder, {
        appId: CORE_SETTINGS_APP_ID,
        scope: 'administration',
        page: 'apps',
        list: 'apps',
      }),
    );
    await admin.sendJson(url, { items: ['alpha', 'zebra'] }, 'PUT');
    const alpha = apps[1];
    if (!alpha) throw new Error('No app.');

    await enrollApp(core, admin, alpha);

    expect(await titles()).toEqual(['Alpha', 'Zebra']);
  });

  it('describe an app, and remove it', async () => {
    await enroll('Zebra');

    const page = await pageOf(core, admin, 'administration', 'app', 'zebra');
    expect(page.title).toBe('Zebra');
    expect(actionIds(page)).toEqual(['log', 'remove-app']);

    expect((await removeApp(core, admin, 'zebra')).status).toBe(200);
    expect(await titles()).toEqual([]);
    expect((await readPage(core, admin, 'administration', 'app', 'zebra')).status).toBe(404);
  });

  it('show those who only view them no action', async () => {
    await enroll('Zebra');
    const member = createTestBrowser();
    const { account } = await register(core, member, 'grace@example.com');
    expect((await readPage(core, member, 'administration', 'apps')).status).toBe(403);
    await setPermissions(core, admin, account.id, ['admin:apps:read']);

    const page = await pageOf(core, member, 'administration', 'app', 'zebra');

    expect(actionIds(page)).toEqual(['log']);
    expect((await removeApp(core, member, 'zebra')).status).toBe(403);
    expect((await enrollNativeClient(core, member, CLIENT)).status).toBe(403);
  });

  it('enroll and remove the clients installed on devices', async () => {
    expect((await enrollNativeClient(core, admin, { nope: true })).status).toBe(422);
    expect((await enrollNativeClient(core, admin, CLIENT)).status).toBe(200);
    const clients = async () =>
      listOf(await pageOf(core, admin, 'administration', 'apps'), 'clients');
    expect(await clients()).toMatchObject([{ title: 'Notes phone' }]);

    expect((await removeNativeClient(core, admin, CLIENT.id)).status).toBe(200);
    expect(await clients()).toMatchObject([{ description: 'Removed. Nobody can sign in to it' }]);
  });
});

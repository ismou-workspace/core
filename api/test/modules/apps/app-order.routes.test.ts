import { CORE_API_PATHS, type Launcher } from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS, type EnrolledAppList } from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SAMPLE_MANIFEST, startTestApp, type TestApp } from '../../support/test-app';
import { enrollApp, register, startTestCore, type TestCore } from '../../support/test-core';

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

const enrolled = async () =>
  ((await (await admin.request(core.api(CORE_WEB_API_PATHS.apps))).json()) as EnrolledAppList).apps;

const reorder = (browser: TestBrowser, appIds: string[]) =>
  browser.sendJson(core.api(CORE_WEB_API_PATHS.appOrder), { appIds }, 'PUT');

describe('app order', () => {
  it('lists new apps last, then in the order administrators set, launcher included', async () => {
    await enroll('Zebra');
    await enroll('Alpha');
    const [zebra, alpha] = await enrolled();
    expect([zebra?.name, alpha?.name]).toEqual(['Zebra', 'Alpha']);

    expect((await reorder(admin, [alpha?.id ?? '', zebra?.id ?? ''])).status).toBe(204);

    expect((await enrolled()).map((app) => app.name)).toEqual(['Alpha', 'Zebra']);
    const launcher = (await (
      await admin.request(core.api(CORE_API_PATHS.launcher))
    ).json()) as Launcher;
    expect(launcher.entries.map((entry) => entry.name)).toEqual([
      'Artemis',
      'Alpha',
      'Zebra',
      'Account',
      'Admin',
    ]);
  });

  it('keeps the place of a re-enrolled app', async () => {
    await enroll('Zebra');
    await enroll('Alpha');
    const [zebra, alpha] = await enrolled();
    await reorder(admin, [alpha?.id ?? '', zebra?.id ?? '']);

    const alphaApp = apps[1];
    if (!alphaApp) throw new Error('No app.');
    await enrollApp(core, admin, alphaApp);

    expect((await enrolled()).map((app) => app.name)).toEqual(['Alpha', 'Zebra']);
  });

  it('refuses an order that does not name every app once', async () => {
    await enroll('Zebra');
    await enroll('Alpha');
    const [zebra, alpha] = await enrolled();

    expect((await reorder(admin, [zebra?.id ?? ''])).status).toBe(409);
    expect((await reorder(admin, [zebra?.id ?? '', zebra?.id ?? ''])).status).toBe(409);
    expect((await reorder(admin, [alpha?.id ?? '', 'Not an app id'])).status).toBe(400);
  });

  it('is for administrators only', async () => {
    await enroll('Zebra');
    const member = createTestBrowser();
    await register(core, member, 'grace@example.com');

    expect(
      (
        await reorder(
          member,
          (await enrolled()).map((app) => app.id),
        )
      ).status,
    ).toBe(403);
  });
});

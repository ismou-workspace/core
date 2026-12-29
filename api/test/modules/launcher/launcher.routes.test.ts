import {
  type AppManifestDeclaration,
  CORE_API_PATHS,
  type Launcher,
} from '@ismou-workspace/contracts';
import { CORE_BRAND_ICON_PATHS, CORE_PAGE_PATHS } from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  EMPTY_SETTINGS,
  SAMPLE_MANIFEST,
  startTestApp,
  type TestApp,
} from '../../support/test-app';
import {
  enrollApp,
  register,
  signInToApp,
  startTestCore,
  type TestCore,
} from '../../support/test-core';

let core: TestCore;
beforeEach(async () => {
  core = await startTestCore();
});
const apps: TestApp[] = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await app.close();
  await core.close();
});

/** Enrolls a sample app whose manifest says `more`. */
async function enroll(admin: TestBrowser, more: Partial<AppManifestDeclaration>) {
  const app = await startTestApp(core.url, {
    manifest: { ...SAMPLE_MANIFEST, ...more },
    ...(more.settings && { settings: EMPTY_SETTINGS }),
  });
  apps.push(app);
  await enrollApp(core, admin, app);
  return app;
}

const launcherOf = async (browser: TestBrowser) =>
  (await (await browser.request(core.api(CORE_API_PATHS.launcher))).json()) as Launcher;

describe('launcher', () => {
  it('offers Artemis and Settings to every account, and says who administers', async () => {
    const admin = createTestBrowser();
    const member = createTestBrowser();
    await register(core, admin, 'ada@example.com');
    await register(core, member, 'grace@example.com');

    const launcher = await launcherOf(member);
    expect(launcher.entries).toEqual([
      {
        id: 'artemis',
        kind: 'app',
        name: 'Artemis',
        url: core.api(CORE_PAGE_PATHS.home),
        iconUrl: core.api(CORE_BRAND_ICON_PATHS.artemis),
        tint: 'pink',
        goKey: 'a',
        hasSettings: true,
      },
      {
        id: 'settings',
        kind: 'settings',
        name: 'Settings',
        url: core.api(CORE_PAGE_PATHS.settings),
        iconUrl: core.api(CORE_BRAND_ICON_PATHS.settings),
        tint: null,
        goKey: 's',
        hasSettings: false,
      },
    ]);
    expect(launcher.administers).toBe(false);
    expect((await launcherOf(admin)).administers).toBe(true);
  });

  it('names the platform by its major and minor version', async () => {
    const member = createTestBrowser();
    await register(core, member, 'grace@example.com');

    // The core under test is 0.11.0 (`TEST_CORE_VERSION`).
    expect((await launcherOf(member)).version).toBe('0.11');
  });

  it('lists the apps, those seldom opened last, and no source', async () => {
    const admin = createTestBrowser();
    await register(core, admin, 'ada@example.com');
    await enroll(admin, { id: 'office', name: 'Office', listed: false });
    await enroll(admin, {
      id: 'mail',
      name: 'Mail',
      tint: 'blue',
      goKey: 'm',
      settings: { scopes: ['account'], place: 'apps' },
    });
    await enroll(admin, {
      id: 'bridge',
      name: 'Bridge',
      listed: false,
      settings: { scopes: ['account'], place: 'sources' },
    });
    // The letter of an earlier app is taken.
    await enroll(admin, { id: 'notes', name: 'Notes', goKey: 'm' });

    const { entries, bar } = await launcherOf(admin);

    expect(entries.map(({ id }) => id)).toEqual(['artemis', 'mail', 'notes', 'office', 'settings']);
    expect(entries[1]).toMatchObject({ tint: 'blue', goKey: 'm', hasSettings: true });
    expect(entries[2]).not.toHaveProperty('goKey');
    expect(entries[3]).toMatchObject({ more: true });
    expect(bar).toEqual({ url: core.api(CORE_PAGE_PATHS.bar) });
  });

  it('lists a scheme only when an app the account allowed declares it', async () => {
    const admin = createTestBrowser();
    const member = createTestBrowser();
    await register(core, admin, 'ada@example.com');
    await register(core, member, 'grace@example.com');
    await enroll(admin, { id: 'notes', name: 'Notes' });
    expect((await launcherOf(admin)).opens).toEqual([]);

    const mail = await enroll(admin, {
      id: 'mail',
      name: 'Mail',
      opens: { mailto: '/compose', 'web+mail': '/compose' },
    });
    await signInToApp(admin, mail);

    expect((await launcherOf(admin)).opens).toEqual(['mailto', 'web+mail']);
    expect((await launcherOf(member)).opens).toEqual([]);
  });

  it('requires a browser session or a valid access token', async () => {
    const anonymous = await createTestBrowser().request(core.api(CORE_API_PATHS.launcher));
    expect(anonymous.status).toBe(401);

    const forged = await fetch(core.api(CORE_API_PATHS.launcher), {
      headers: { authorization: 'Bearer not-a-token' },
    });
    expect(forged.status).toBe(401);
  });
});

describe('brand icons', () => {
  it.each(Object.values(CORE_BRAND_ICON_PATHS))('serves %s, embeddable by apps', async (path) => {
    const response = await fetch(core.api(path));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toMatch(/^image\/svg\+xml/);
    expect(response.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    // Revalidated on each use: a release's redrawn mark shows at once.
    expect(response.headers.get('cache-control')).toBe('public, no-cache');
    expect(response.headers.get('etag')).toBeTruthy();
    expect(await response.text()).toMatch(/^<svg /);
  });

  it('keeps every other response same-origin', async () => {
    const response = await fetch(core.api('/api/unknown'));

    expect(response.status).toBe(404);
    expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(await response.json()).toEqual({
      error: { message: 'No route for GET /api/unknown.' },
    });
  });
});

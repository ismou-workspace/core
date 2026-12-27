import { CORE_API_PATHS, type Launcher } from '@ismou-workspace/contracts';
import {
  CORE_ACCOUNT_PAGE_PATH,
  CORE_ADMIN_PAGE_PATH,
  CORE_BRAND_ICON_PATHS,
  CORE_HOME_PAGE_PATH,
} from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { register, startTestCore, type TestCore } from '../../support/test-core';

let core: TestCore;
beforeEach(async () => {
  core = await startTestCore();
});
afterEach(() => core.close());

const launcherOf = async (browser: TestBrowser) =>
  (await (await browser.request(core.api(CORE_API_PATHS.launcher))).json()) as Launcher;

describe('launcher', () => {
  it('offers Account to every account, and Admin to administrators only', async () => {
    const admin = createTestBrowser();
    const member = createTestBrowser();
    await register(core, admin, 'ada@example.com');
    await register(core, member, 'grace@example.com');

    expect((await launcherOf(member)).entries).toEqual([
      {
        id: 'artemis',
        kind: 'app',
        name: 'Artemis',
        url: core.api(CORE_HOME_PAGE_PATH),
        iconUrl: core.api(CORE_BRAND_ICON_PATHS.artemis),
      },
      {
        more: true,
        id: 'account',
        kind: 'account',
        name: 'Account',
        url: core.api(CORE_ACCOUNT_PAGE_PATH),
        iconUrl: core.api(CORE_BRAND_ICON_PATHS.account),
      },
    ]);
    const { entries } = await launcherOf(admin);
    expect(entries.map((entry) => entry.kind)).toEqual(['app', 'account', 'admin']);
    expect(entries[2]).toMatchObject({
      name: 'Admin',
      url: core.api(CORE_ADMIN_PAGE_PATH),
      iconUrl: core.api(CORE_BRAND_ICON_PATHS.admin),
    });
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

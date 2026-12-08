import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { createTestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SAMPLE_MANIFEST, startTestApp, type TestApp } from '../../support/test-app';
import {
  enrollApp,
  register,
  startTestCore,
  TEST_PASSWORD,
  type TestCore,
} from '../../support/test-core';

let core: TestCore;
let apps: TestApp[];

beforeEach(async () => {
  core = await startTestCore();
  apps = [];
});

afterEach(async () => {
  for (const app of apps) await app.close();
  await core.close();
});

describe('account deletion notice', () => {
  it('tells every enrolled app, so each drops what belonged to the account', async () => {
    const admin = createTestBrowser();
    await register(core, admin, 'ada@example.com');
    for (let index = 0; index < 2; index++) {
      const app = await startTestApp(core.url, {
        manifest: { ...SAMPLE_MANIFEST, id: `notes-${index}` },
      });
      apps.push(app);
      await enrollApp(core, admin, app);
    }
    const browser = createTestBrowser();
    const grace = await register(core, browser, 'grace@example.com');

    const response = await browser.sendJson(
      core.api(CORE_WEB_API_PATHS.currentAccount),
      { password: TEST_PASSWORD },
      'DELETE',
    );

    expect(response.status).toBe(204);
    // Told in the background: the deletion never waits for the apps.
    await vi.waitFor(() => {
      for (const app of apps) expect(app.deletedAccounts).toEqual([grace.account.id]);
    });
  });

  it('deletes the account even when an app cannot be reached', async () => {
    const admin = createTestBrowser();
    await register(core, admin, 'ada@example.com');
    const app = await startTestApp(core.url);
    await enrollApp(core, admin, app);
    await app.close();
    const browser = createTestBrowser();
    await register(core, browser, 'grace@example.com');

    const response = await browser.sendJson(
      core.api(CORE_WEB_API_PATHS.currentAccount),
      { password: TEST_PASSWORD },
      'DELETE',
    );

    expect(response.status).toBe(204);
  });
});

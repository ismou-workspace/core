import { CORE_PROTOCOL_PATHS, fillPath, RETURN_TO_PARAM } from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { createTestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SAMPLE_MANIFEST, startTestApp, type TestApp } from '../../support/test-app';
import { enrollApp, register, startTestCore, type TestCore } from '../../support/test-core';

let core: TestCore;
let apps: TestApp[];

beforeEach(async () => {
  core = await startTestCore();
  apps = [];
  const admin = createTestBrowser();
  await register(core, admin, 'ada@example.com');
  for (const [id, opens] of [
    ['mail', { mailto: '/compose' }],
    ['calendar', { 'web+event': '/new?from=link' }],
    ['other-mail', { mailto: '/write' }],
  ] as const) {
    const app = await startTestApp(core.url, {
      manifest: { ...SAMPLE_MANIFEST, id, name: id, opens },
    });
    apps.push(app);
    await enrollApp(core, admin, app);
  }
});

afterEach(async () => {
  for (const app of apps) await app.close();
  await core.close();
});

const open = (address: string) =>
  fetch(core.api(`${CORE_PROTOCOL_PATHS.open}?${new URLSearchParams({ url: address })}`), {
    redirect: 'manual',
  });

const locationOf = async (address: string) => {
  const response = await open(address);
  expect(response.status).toBe(302);
  return new URL(response.headers.get('location') ?? '');
};

describe('/open', () => {
  it('sends an address to the first app opening its scheme, whole, without a sign-in', async () => {
    const location = await locationOf('mailto:a@example.com?subject=Hi');

    expect(location.origin).toBe(apps[0]?.url);
    expect(location.pathname).toBe('/compose');
    expect(location.searchParams.get('url')).toBe('mailto:a@example.com?subject=Hi');
  });

  it('keeps the query of the address and of the app’s path', async () => {
    const address = 'web+event:?title=Lunch&with=a%40example.com&start=2027-01-02T12:00:00Z';

    const location = await locationOf(address);

    expect(location.pathname).toBe('/new');
    expect(location.searchParams.get('from')).toBe('link');
    expect(location.searchParams.get('url')).toBe(address);
  });

  it.each([
    'https://example.com',
    'javascript:alert(1)',
    'data:text/html,hi',
    'file:///etc/passwd',
    'blob:x',
    'not an address',
  ])('refuses %s', async (address) => {
    expect((await open(address)).status).toBe(400);
  });

  it('leads to the apps in Settings when none opens the scheme', async () => {
    const location = await locationOf('tel:+3300000000');

    expect(location.href).toBe(core.api('/settings/apps?unopened=tel'));
  });
});

describe('an app’s sign-in', () => {
  const signIn = (appId: string) =>
    fetch(core.api(fillPath(CORE_WEB_API_PATHS.appSignIn, { appId })), { redirect: 'manual' });

  it('leads to the app’s own sign-in, back to its root', async () => {
    const response = await signIn('calendar');

    expect(response.status).toBe(302);
    const location = new URL(response.headers.get('location') ?? '');
    expect(location.origin).toBe(apps[1]?.url);
    expect(location.pathname).toBe('/api/platform/sign-in');
    expect(location.searchParams.get(RETURN_TO_PARAM)).toBe('/');
  });

  it('knows no app that isn’t enrolled', async () => {
    expect((await signIn('nothing')).status).toBe(404);
  });
});

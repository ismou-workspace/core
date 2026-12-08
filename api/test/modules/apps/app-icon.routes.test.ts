import {
  APP_PROTOCOL_PATHS,
  type AppManifest,
  appEndpoint,
  CORE_API_PATHS,
  fillPath,
  type Launcher,
} from '@ismou-workspace/contracts';
import {
  CORE_WEB_API_PATHS,
  type EnrolledApp,
  type EnrolledAppList,
} from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appIcons } from '../../../src/modules/apps/app-icon.entity';
import { appTokenOf, startTestApp, type TestApp } from '../../support/test-app';
import { enrollApp, register, startTestCore, type TestCore } from '../../support/test-core';

const CIRCLE = '<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>';
const SQUARE = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4"/></svg>';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const svg = (content: string) =>
  new Response(content, { headers: { 'content-type': 'image/svg+xml; charset=utf-8' } });

let core: TestCore;
let app: TestApp;
let admin: TestBrowser;
/** What the app answers when the core asks for its icon. */
let serveIcon: () => Response;
/** How many times the core asked for it. */
let iconRequests: number;

beforeEach(async () => {
  serveIcon = () => svg(CIRCLE);
  iconRequests = 0;
  core = await startTestCore({
    // The app's icon as the test sets it; everything else from the app itself.
    fetch: async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.endsWith(APP_PROTOCOL_PATHS.icon)) return globalThis.fetch(input, init);
      iconRequests += 1;
      return serveIcon();
    },
  });
  app = await startTestApp(core.url);
  admin = createTestBrowser();
  await register(core, admin, 'ada@example.com');
});

afterEach(async () => {
  await app.close();
  await core.close();
});

const iconPath = (appId = app.id) => fillPath(CORE_WEB_API_PATHS.appIcon, { appId });

const enrolled = async (): Promise<EnrolledApp | undefined> =>
  ((await (await admin.request(core.api(CORE_WEB_API_PATHS.apps))).json()) as EnrolledAppList)
    .apps[0];

/** The app sends its manifest, as at each start. */
async function sendManifest(manifest: AppManifest) {
  const response = await fetch(core.api(CORE_API_PATHS.appManifest), {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${await appTokenOf(app)}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(manifest),
  });
  expect(response.status).toBe(204);
}

describe("the core's copy of an app's icon", () => {
  it('is taken at enrollment, and handed out with its version', async () => {
    const { iconUrl } = await enrollApp(core, admin, app);

    const url = new URL(iconUrl);
    expect(`${url.origin}${url.pathname}`).toBe(core.api(iconPath()));
    const version = url.searchParams.get('v');
    expect(version).toBeTruthy();
    expect((await enrolled())?.iconUrl).toBe(iconUrl);

    const launcher = (await (
      await admin.request(core.api(CORE_API_PATHS.launcher))
    ).json()) as Launcher;
    expect(launcher.entries.find((entry) => entry.id === app.id)?.iconUrl).toBe(iconUrl);
  });

  it('is served inert, embeddable by apps, kept for long at its version', async () => {
    const { iconUrl } = await enrollApp(core, admin, app);

    const response = await fetch(iconUrl);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(CIRCLE);
    expect(response.headers.get('content-type')).toBe('image/svg+xml');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('content-security-policy')).toMatch(/default-src 'none'.*sandbox/);
    expect(response.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    const etag = response.headers.get('etag');
    expect(etag).toBe(`"${new URL(iconUrl).searchParams.get('v')}"`);

    // Without its version, it is revalidated on each use.
    const unversioned = await fetch(core.api(iconPath()));
    expect(unversioned.headers.get('cache-control')).toBe('public, no-cache');
    const revalidated = await fetch(core.api(iconPath()), {
      headers: { 'if-none-match': etag ?? '' },
    });
    expect(revalidated.status).toBe(304);
  });

  it('is taken again when the app sends its manifest, kept when that fails', async () => {
    const { iconUrl: first } = await enrollApp(core, admin, app);
    const manifest = await app.manifest();

    serveIcon = () => svg(SQUARE);
    await sendManifest(manifest);
    await vi.waitFor(async () => expect((await enrolled())?.iconUrl).not.toBe(first));
    const second = (await enrolled())?.iconUrl ?? '';
    expect(await (await fetch(second)).text()).toBe(SQUARE);

    // Down, or serving no picture: the copy stays.
    for (const failing of [
      () => new Response('Down', { status: 503 }),
      () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }),
      () => svg('<script>alert(1)</script>'),
    ]) {
      const asked = iconRequests;
      serveIcon = failing;
      await sendManifest(manifest);
      await vi.waitFor(() => expect(iconRequests).toBe(asked + 1));
      expect((await enrolled())?.iconUrl).toBe(second);
    }
    expect(await (await fetch(core.api(iconPath()))).text()).toBe(SQUARE);
  });

  it('may be a picture, up to a size', async () => {
    serveIcon = () => new Response(PNG, { headers: { 'content-type': 'image/png' } });
    const { iconUrl } = await enrollApp(core, admin, app);

    const response = await fetch(iconUrl);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG);

    serveIcon = () =>
      new Response(new Uint8Array(256 * 1024 + 1), { headers: { 'content-type': 'image/png' } });
    const asked = iconRequests;
    await sendManifest(await app.manifest());
    await vi.waitFor(() => expect(iconRequests).toBe(asked + 1));
    expect((await enrolled())?.iconUrl).toBe(iconUrl);
  });

  it("leads to the app's own until the core has one, never fails enrollment", async () => {
    serveIcon = () => new Response('Not found', { status: 404 });
    const { iconUrl } = await enrollApp(core, admin, app);

    const own = appEndpoint(app.url, APP_PROTOCOL_PATHS.icon);
    expect(iconUrl).toBe(own);
    const response = await fetch(core.api(iconPath()), { redirect: 'manual' });
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe(own);
  });

  it('is unknown for an app not enrolled', async () => {
    const response = await fetch(core.api(iconPath('unknown')));

    expect(response.status).toBe(404);
  });

  it('goes with the app', async () => {
    await enrollApp(core, admin, app);
    expect(core.database.select().from(appIcons).all()).toHaveLength(1);

    const revoked = await admin.request(
      core.api(fillPath(CORE_WEB_API_PATHS.app, { appId: app.id })),
      {
        method: 'DELETE',
      },
    );
    expect(revoked.status).toBe(204);

    expect(core.database.select().from(appIcons).all()).toHaveLength(0);
    expect((await fetch(core.api(iconPath()))).status).toBe(404);
  });
});

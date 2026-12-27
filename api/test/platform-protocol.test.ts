import {
  APP_PROTOCOL_PATHS,
  type AppSessionState,
  CORE_API_PATHS,
  fillPath,
  type Launcher,
} from '@ismou-workspace/contracts';
import {
  type AccountWithPermissions,
  CORE_ACCOUNT_PAGE_PATH,
  CORE_SIGN_IN_PAGE_PATH,
  CORE_WEB_API_PATHS,
  type CurrentAccountResponse,
  type EnrolledAppList,
  type EnrollmentReview,
} from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { createTestImage } from '@ismou-workspace/test-kit/images';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  appTokenOf,
  PROTECTED_PATH,
  SAMPLE_MANIFEST,
  startTestApp,
  type TestApp,
} from './support/test-app';
import {
  enrollApp,
  register,
  signInToApp,
  startTestCore,
  TEST_PASSWORD,
  type TestCore,
} from './support/test-core';
import { uploadForm } from './support/upload-form';

let core: TestCore;
let app: TestApp;
let admin: TestBrowser;

beforeEach(async () => {
  core = await startTestCore();
  app = await startTestApp(core.url);
  admin = createTestBrowser();
  await register(core, admin, 'ada@example.com');
});

afterEach(async () => {
  await app.close();
  await core.close();
});

const sessionOf = async (browser: TestBrowser, of: TestApp = app) =>
  (await (
    await browser.request(of.endpoint(APP_PROTOCOL_PATHS.session))
  ).json()) as AppSessionState;

const listApps = async () =>
  ((await (await admin.request(core.api(CORE_WEB_API_PATHS.apps))).json()) as EnrolledAppList).apps;

/** Waits for what the app does in the background (a manifest sent, a logout handled). */
async function eventually(check: () => boolean | Promise<boolean>) {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('Never happened.');
}

describe('enrollment', () => {
  it('starts with an unenrolled app showing its manifest, its key included', async () => {
    const session = await sessionOf(admin);
    expect(session).toMatchObject({
      status: 'unenrolled',
      coreUrl: core.url,
      manifest: { ...SAMPLE_MANIFEST, url: app.url, provides: {} },
    });
    expect(session.status === 'unenrolled' && session.manifest.jwks.keys).toHaveLength(1);
  });

  it('reviews a pasted manifest against the live app, for administrators only', async () => {
    const manifest = await app.manifest();
    const member = createTestBrowser();
    await register(core, member, 'grace@example.com');
    const review = (browser: TestBrowser, body: unknown) =>
      browser.sendJson(core.api(CORE_WEB_API_PATHS.enrollmentReviews), body);

    expect((await review(member, { manifest })).status).toBe(403);
    const reviewed = await review(admin, { manifest });
    expect((await reviewed.json()) as EnrollmentReview).toEqual({
      manifest,
      warnings: ['sensitive_permissions'],
    });

    // A manifest that is not the app's own: another key, other permissions.
    const [key] = manifest.jwks.keys;
    const forgedKey = { ...manifest, jwks: { keys: [{ ...key, x: 'forged' }] } };
    expect((await review(admin, { manifest: forgedKey })).status).toBe(422);
    const morePermissions = {
      ...manifest,
      permissions: [...manifest.permissions, 'notes.folder:read'],
    };
    expect((await review(admin, { manifest: morePermissions })).status).toBe(422);
  });

  it('registers the app, which notices it by itself and sends its manifest', async () => {
    const enrolled = await enrollApp(core, admin, app);
    expect(enrolled).toMatchObject({
      id: 'notes',
      name: 'Notes',
      url: app.url,
      types: SAMPLE_MANIFEST.types,
      provides: {},
    });

    expect((await sessionOf(admin)).status).toBe('unauthenticated');
    expect((await listApps()).map(({ id }) => id)).toEqual(['notes']);
  });

  it('lists enrolled apps to holders of admin:apps:read only', async () => {
    await enrollApp(core, admin, app);
    const member = createTestBrowser();
    await register(core, member, 'grace@example.com');

    expect((await member.request(core.api(CORE_WEB_API_PATHS.apps))).status).toBe(403);
    expect((await admin.request(core.api(CORE_WEB_API_PATHS.apps))).status).toBe(200);
  });

  it('grants the app its own tokens only once enrolled, and only with its key', async () => {
    expect((await app.requestAppToken()).status).toBe(401);
    await enrollApp(core, admin, app);
    expect((await app.requestAppToken()).status).toBe(200);

    const impostor = await startTestApp(core.url);
    try {
      // Same app id, another key: the core knows only the enrolled one.
      expect((await impostor.requestAppToken()).status).toBe(401);
    } finally {
      await impostor.close();
    }
  });

  it('applies an update that asks for less at once, and keeps one asking for more', async () => {
    await enrollApp(core, admin, app);
    const manifest = await app.manifest();
    // A fresh token each time: a change of what the app may do revokes its tokens.
    const sendManifest = async (body: unknown) =>
      fetch(core.api(CORE_API_PATHS.appManifest), {
        method: 'PUT',
        headers: {
          authorization: `Bearer ${await appTokenOf(app)}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
      });

    expect((await sendManifest({ ...manifest, name: 'Notebook' })).status).toBe(204);
    expect((await listApps())[0]).toMatchObject({ name: 'Notebook', pendingUpdate: null });

    const wider = { ...manifest, permissions: [...manifest.permissions, 'notes.folder:read'] };
    expect((await sendManifest(wider)).status).toBe(204);
    const [pending] = await listApps();
    expect(pending?.permissions).not.toContain('notes.folder:read');
    expect(pending?.pendingUpdate?.permissions).toContain('notes.folder:read');

    const approve = await admin.request(
      core.api(fillPath(CORE_WEB_API_PATHS.appPendingUpdate, { appId: 'notes' })),
      { method: 'POST' },
    );
    expect(approve.status).toBe(200);
    expect((await listApps())[0]).toMatchObject({ pendingUpdate: null });
    expect((await listApps())[0]?.permissions).toContain('notes.folder:read');

    // An app sends its own manifest only.
    expect((await sendManifest({ ...manifest, id: 'other' })).status).toBe(403);
  });
});

describe('sign-in and consent', () => {
  beforeEach(async () => {
    await enrollApp(core, admin, app);
  });

  it('asks consent the first time, then signs in silently with the core session', async () => {
    const first = await signInToApp(admin, app);
    expect(first).toEqual({ url: `${app.url}/notes`, consentAsked: true });

    const session = await sessionOf(admin);
    expect(session).toMatchObject({
      status: 'authenticated',
      account: { email: 'ada@example.com' },
    });
    expect(session.status === 'authenticated' && session.permissions.toSorted()).toEqual([
      'account:read',
      'notes.note:read',
      'notes.note:write',
    ]);
    expect((await admin.request(app.endpoint(PROTECTED_PATH))).status).toBe(200);

    const again = await signInToApp(admin, app);
    expect(again).toEqual({ url: `${app.url}/notes`, consentAsked: false });
  });

  it("tells the app whether the account administers the platform's apps", async () => {
    await signInToApp(admin, app);
    expect(await sessionOf(admin)).toMatchObject({ administrator: true });

    const member = createTestBrowser();
    await register(core, member, 'grace@example.com');
    await signInToApp(member, app);
    expect(await sessionOf(member)).toMatchObject({
      status: 'authenticated',
      administrator: false,
    });
  });

  it('sends a denying account back to the platform, signed out of the app', async () => {
    const { url } = await signInToApp(admin, app, { consent: 'deny' });

    expect(url).toBe(`${core.url}${CORE_ACCOUNT_PAGE_PATH}`);
    expect((await sessionOf(admin)).status).toBe('unauthenticated');
  });

  it('asks consent again only for what an approved update adds', async () => {
    await signInToApp(admin, app);
    const manifest = await app.manifest();
    await fetch(core.api(CORE_API_PATHS.appManifest), {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${await appTokenOf(app)}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        ...manifest,
        permissions: [...manifest.permissions, 'notes.folder:read'],
      }),
    });
    await admin.request(
      core.api(fillPath(CORE_WEB_API_PATHS.appPendingUpdate, { appId: 'notes' })),
      {
        method: 'POST',
      },
    );

    // The app still asks for its own manifest's permissions: nothing new to allow.
    expect((await signInToApp(admin, app)).consentAsked).toBe(false);
  });

  it('asks consent again of an app enrolled anew, and for what it stopped asking then asks again', async () => {
    await signInToApp(admin, app);
    const manifest = await app.manifest();
    const sendManifest = async (permissions: string[]) =>
      fetch(core.api(CORE_API_PATHS.appManifest), {
        method: 'PUT',
        headers: {
          authorization: `Bearer ${await appTokenOf(app)}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ ...manifest, permissions }),
      });

    // Fewer permissions apply at once, and leave the consents; asking again waits for approval.
    await sendManifest(
      manifest.permissions.filter((permission) => permission !== 'notes.note:write'),
    );
    await sendManifest(manifest.permissions);
    await admin.request(
      core.api(fillPath(CORE_WEB_API_PATHS.appPendingUpdate, { appId: 'notes' })),
      {
        method: 'POST',
      },
    );
    expect((await signInToApp(admin, app)).consentAsked).toBe(true);

    // Enrolled again, maybe another client behind the same id: every consent goes.
    await enrollApp(core, admin, app);
    expect((await signInToApp(admin, app)).consentAsked).toBe(true);
  });

  it('releases the avatar in the ID token: its seed, else the URL of its picture', async () => {
    await signInToApp(admin, app);
    const { current } = (await (
      await admin.request(core.api(CORE_WEB_API_PATHS.currentSession))
    ).json()) as CurrentAccountResponse;
    const seed = current?.account.avatar.kind === 'generated' && current.account.avatar.seed;
    expect(seed).toBeTruthy();
    const generated = app.idTokenClaims().at(-1);
    expect(generated).toMatchObject({ avatar_seed: seed });
    expect(generated).not.toHaveProperty('picture');
    expect(generated).toHaveProperty('sid');

    const upload = await admin.request(core.api(CORE_WEB_API_PATHS.currentAccountAvatarPhoto), {
      method: 'PUT',
      body: uploadForm(await createTestImage({ width: 10, height: 10 })),
    });
    const { account } = (await upload.json()) as AccountWithPermissions;
    await signInToApp(admin, app);
    const uploaded = app.idTokenClaims().at(-1);
    expect(uploaded).toMatchObject({
      picture: account.avatar.kind === 'file' ? account.avatar.url : 'missing',
    });
    expect(uploaded).not.toHaveProperty('avatar_seed');
  });

  it('sends a browser without core session to the core sign-in page', async () => {
    const { url } = await signInToApp(createTestBrowser(), app);
    const signInPage = new URL(url);
    expect(signInPage.origin + signInPage.pathname).toBe(`${core.url}${CORE_SIGN_IN_PAGE_PATH}`);
    expect(signInPage.searchParams.get('return_to')).toMatch(/^\/interaction\//);
  });

  it('refuses an authorization request that was not pushed (PAR is required)', async () => {
    const direct = await admin.navigate(
      `${core.url}/oidc/auth?${new URLSearchParams({
        client_id: 'notes',
        response_type: 'code',
        redirect_uri: app.endpoint(APP_PROTOCOL_PATHS.callback),
        scope: 'openid notes.note:read',
        code_challenge: 'x'.repeat(43),
        code_challenge_method: 'S256',
      })}`,
    );
    expect(direct.response.status).toBe(400);
  });

  it("lets the app's server read its account's launcher; the account's deletion ends it", async () => {
    const member = createTestBrowser();
    const { account } = await register(core, member, 'grace@example.com');
    await signInToApp(member, app);
    const [accessToken] = app.accessTokens();
    const readLauncher = () =>
      fetch(core.api(CORE_API_PATHS.launcher), {
        headers: { authorization: `Bearer ${accessToken}` },
      });

    const response = await readLauncher();
    expect(response.status).toBe(200);
    const { entries } = (await response.json()) as Launcher;
    expect(entries.map((entry) => entry.kind)).toEqual(['app', 'app', 'account']);
    expect(entries[1]).toMatchObject({
      kind: 'app',
      name: SAMPLE_MANIFEST.name,
      url: app.url,
      iconUrl: app.endpoint(APP_PROTOCOL_PATHS.icon),
    });

    // Deleting the account drops every token issued for it, and tells the app.
    await member.sendJson(
      core.api(CORE_WEB_API_PATHS.currentAccount),
      { password: TEST_PASSWORD },
      'DELETE',
    );
    expect((await readLauncher()).status).toBe(401);
    await eventually(() => app.deletedAccounts.includes(account.id));
  });

  it('revokes an app: its tokens stop working and it shows its manifest again', async () => {
    await signInToApp(admin, app);
    const [accessToken] = app.accessTokens();
    const readLauncher = () =>
      fetch(core.api(CORE_API_PATHS.launcher), {
        headers: { authorization: `Bearer ${accessToken}` },
      });
    expect((await readLauncher()).status).toBe(200);

    const revoked = await admin.request(
      core.api(fillPath(CORE_WEB_API_PATHS.app, { appId: 'notes' })),
      { method: 'DELETE' },
    );
    expect(revoked.status).toBe(204);

    expect((await readLauncher()).status).toBe(401);
    await eventually(async () => (await sessionOf(admin)).status === 'unenrolled');
    expect(app.sessionCount()).toBe(0);
  });

  it('signs out everywhere: the app, the core, and every other app of the browser', async () => {
    const other = await startTestApp(core.url, { manifest: { ...SAMPLE_MANIFEST, id: 'tasks' } });
    try {
      await enrollApp(core, admin, other);
      await signInToApp(admin, app);
      await signInToApp(admin, other);
      expect((await sessionOf(admin, other)).status).toBe('authenticated');

      const signOut = await admin.request(app.endpoint(APP_PROTOCOL_PATHS.signOut), {
        method: 'POST',
      });
      const { redirectTo } = (await signOut.json()) as { redirectTo: string };
      // The core's end-session page confirms by auto-submitting its form.
      const { url } = await admin.submitFirstForm(await admin.navigate(redirectTo), {
        logout: 'yes',
      });

      expect(new URL(url).origin).toBe(app.url);
      expect((await sessionOf(admin)).status).toBe('unauthenticated');
      // The other app learnt it from the core (back-channel logout).
      expect(other.sessionCount()).toBe(0);
      const current = await (
        await admin.request(core.api(CORE_WEB_API_PATHS.currentSession))
      ).json();
      expect(current).toEqual({ current: null, preferences: null });
    } finally {
      await other.close();
    }
  });
});

describe('enrollment from the app URL', () => {
  const review = (url: string) =>
    admin.sendJson(core.api(CORE_WEB_API_PATHS.enrollmentReviews), { url });

  it('reads the manifest from the app itself', async () => {
    const response = await review(`${app.url}/`);
    expect(response.status).toBe(200);
    expect(((await response.json()) as EnrollmentReview).manifest).toEqual(await app.manifest());

    const enrolled = await admin.sendJson(core.api(CORE_WEB_API_PATHS.apps), { url: app.url });
    expect(enrolled.status).toBe(201);
    expect((await listApps()).map(({ url }) => url)).toEqual([app.url]);
  });

  it('finds no app where none answers', async () => {
    expect((await review(`${app.url}/elsewhere`)).status).toBe(502);
  });
});

describe('an app living under a base path', () => {
  let based: TestApp;

  beforeEach(async () => {
    based = await startTestApp(core.url, {
      manifest: { ...SAMPLE_MANIFEST, id: 'tools' },
      basePath: '/tools/notes',
    });
  });

  afterEach(async () => {
    await based.close();
  });

  it('enrolls, signs in and comes back under its base path', async () => {
    expect((await based.manifest()).url).toBe(based.url);
    const enrolled = await admin.sendJson(core.api(CORE_WEB_API_PATHS.apps), { url: based.url });
    expect(enrolled.status).toBe(201);
    await eventually(async () => (await sessionOf(admin, based)).status === 'unauthenticated');

    const { url } = await signInToApp(admin, based, { returnTo: '/tools/notes/notes' });
    expect(url).toBe(`${based.url}/notes`);
    expect((await admin.request(based.endpoint(PROTECTED_PATH))).status).toBe(200);
  });

  it('keeps sign-in returns within the app', async () => {
    await admin.sendJson(core.api(CORE_WEB_API_PATHS.apps), { url: based.url });
    await eventually(async () => (await sessionOf(admin, based)).status === 'unauthenticated');
    const { url } = await signInToApp(admin, based, { returnTo: '/elsewhere' });
    expect(url).toBe(`${based.url}/`);
  });

  it('may not hold, nor lie within, another app', async () => {
    const enrolled = await admin.sendJson(core.api(CORE_WEB_API_PATHS.apps), { url: based.url });
    expect(enrolled.status).toBe(201);
    const manifest = await app.manifest();
    const within = { ...manifest, url: `${based.url}/inner` };
    expect(
      (await admin.sendJson(core.api(CORE_WEB_API_PATHS.enrollmentReviews), { manifest: within }))
        .status,
    ).toBe(409);
  });

  it('lives on the core host under /apps/<its id> only', async () => {
    const manifest = await based.manifest();
    const atCore = (url: string) =>
      admin.sendJson(core.api(CORE_WEB_API_PATHS.enrollmentReviews), {
        manifest: { ...manifest, url },
      });
    expect((await atCore(`${core.url}/admin`)).status).toBe(400);
    expect((await atCore(`${core.url}/apps/other`)).status).toBe(400);
    // Its place, but nothing serves it there (a gateway would): its live manifest is unreachable.
    expect((await atCore(`${core.url}/apps/tools`)).status).toBe(502);
  });
});

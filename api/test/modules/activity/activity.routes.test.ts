import { type ActivityReport, CORE_ACTIVITY_PATHS, fillPath } from '@ismou-workspace/contracts';
import {
  ACTIVITY_LOG_API_PATHS,
  type ActivityEventPage,
  type ActivityEventQuery,
  CORE_WEB_API_PATHS,
  formatActivityEventQuery,
} from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createMemoryProviders } from '../../support/memory-providers';
import { appTokenOf, SAMPLE_MANIFEST, startTestApp, type TestApp } from '../../support/test-app';
import {
  enrollApp as enrollTestApp,
  register,
  signInToApp,
  startTestCore,
  TEST_PASSWORD,
  type TestCore,
} from '../../support/test-core';

let core: TestCore;
let apps: TestApp[];
let admin: TestBrowser;
let adminId: string;

beforeEach(async () => {
  core = await startTestCore();
  apps = [];
  admin = createTestBrowser();
  adminId = (await register(core, admin, 'ada@example.com')).account.id;
});

afterEach(async () => {
  for (const app of apps) await app.close();
  await core.close();
});

async function readEvents(browser: TestBrowser, query: ActivityEventQuery = {}) {
  const search = formatActivityEventQuery(query);
  const response = await browser.request(
    core.api(`${ACTIVITY_LOG_API_PATHS.events}${search ? `?${search}` : ''}`),
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as ActivityEventPage).events;
}

/** Enrolls the sample app, providing `notes.*` types, with its own token. */
async function enrollApp(): Promise<{ app: TestApp; token: string }> {
  const app = await startTestApp(core.url, {
    manifest: { ...SAMPLE_MANIFEST, id: `notes-${apps.length + 1}` },
    providers: createMemoryProviders().providers,
  });
  apps.push(app);
  await enrollTestApp(core, admin, app);
  return { app, token: await appTokenOf(app) };
}

function report(token: string | undefined, body: ActivityReport, origin?: string) {
  return fetch(core.api(CORE_ACTIVITY_PATHS.reports), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` }),
      ...(origin && { origin }),
    },
    body: JSON.stringify(body),
  });
}

describe('reading the activity log', () => {
  it('requires admin:logs:read', async () => {
    const member = createTestBrowser();
    await register(core, member, 'grace@example.com', 'Grace Hopper');

    expect(
      (await createTestBrowser().request(core.api(ACTIVITY_LOG_API_PATHS.events))).status,
    ).toBe(401);
    expect((await member.request(core.api(ACTIVITY_LOG_API_PATHS.events))).status).toBe(403);
    expect((await admin.request(core.api(ACTIVITY_LOG_API_PATHS.events))).status).toBe(200);
  });

  it('rejects invalid filters', async () => {
    const response = await admin.request(core.api(`${ACTIVITY_LOG_API_PATHS.events}?level=loud`));
    expect(response.status).toBe(400);
  });
});

describe('core instrumentation', () => {
  it('records registrations and sign-ins, resolving the account', async () => {
    const browser = createTestBrowser();
    await browser.sendJson(core.api(CORE_WEB_API_PATHS.sessions), {
      email: 'ada@example.com',
      password: TEST_PASSWORD,
    });

    const events = await readEvents(admin);
    expect(events.map(({ action }) => action)).toEqual(['account:signed-in', 'account:registered']);
    expect(events[0]).toMatchObject({
      level: 'info',
      accountId: adminId,
      account: { id: adminId, name: 'Ada Lovelace', email: 'ada@example.com' },
      appId: null,
      app: null,
    });
  });

  it('records failed sign-ins as warnings, for known and unknown emails, never the password', async () => {
    const browser = createTestBrowser();
    for (const email of ['ada@example.com', 'nobody@example.com']) {
      const response = await browser.sendJson(core.api(CORE_WEB_API_PATHS.sessions), {
        email,
        password: 'wrong password',
      });
      expect(response.status).toBe(401);
    }

    const events = await readEvents(admin, { level: 'warn' });
    expect(events).toMatchObject([
      {
        action: 'account:sign-in-failed',
        level: 'warn',
        accountId: null,
        details: { email: 'nobody@example.com' },
      },
      {
        action: 'account:sign-in-failed',
        level: 'warn',
        accountId: adminId,
        details: { email: 'ada@example.com' },
      },
    ]);
    expect(JSON.stringify(events)).not.toContain('wrong password');
  });

  it('records sign-outs and permission changes by the administrator', async () => {
    const member = await register(core, createTestBrowser(), 'grace@example.com', 'Grace Hopper');
    await admin.sendJson(
      core.api(fillPath(CORE_WEB_API_PATHS.accountPermissions, { accountId: member.account.id })),
      { permissions: ['admin:apps:read'] },
      'PUT',
    );
    await admin.request(core.api(CORE_WEB_API_PATHS.currentSession), { method: 'DELETE' });
    const reader = createTestBrowser();
    await reader.sendJson(core.api(CORE_WEB_API_PATHS.sessions), {
      email: 'ada@example.com',
      password: TEST_PASSWORD,
    });

    const [, signedOut, changed] = await readEvents(reader);
    expect(signedOut).toMatchObject({ action: 'account:signed-out', accountId: adminId });
    expect(changed).toMatchObject({
      action: 'admin:permissions-changed',
      accountId: adminId,
      details: {
        targetAccountId: member.account.id,
        added: ['admin:apps:read'],
        removed: [],
      },
    });
  });

  it('records enrollments and revocations, keeping the app id after revocation', async () => {
    const { app } = await enrollApp();
    const [enrolled] = await readEvents(admin, { action: 'app:enrolled' });
    expect(enrolled).toMatchObject({
      accountId: adminId,
      appId: 'notes-1',
      app: { name: 'Notes' },
      details: {
        permissions: SAMPLE_MANIFEST.permissions,
        provides: ['notes.folder', 'notes.note'],
      },
    });
    const appId = enrolled?.appId ?? '';

    await admin.request(core.api(fillPath(CORE_WEB_API_PATHS.app, { appId })), {
      method: 'DELETE',
    });

    const events = await readEvents(admin, { appId });
    expect(events).toMatchObject([
      {
        action: 'app:revoked',
        appId,
        app: null,
        details: { name: 'Notes', url: app.url, filesDeleted: false },
      },
      { action: 'app:enrolled', appId, app: null },
    ]);
  });
});

describe('apps reporting their events', () => {
  it('records an event of the app, authenticated with its own token', async () => {
    const { token } = await enrollApp();

    const response = await report(token, {
      level: 'info',
      action: 'notes:note-created',
      accountId: adminId,
      details: { noteId: 'n-1' },
    });
    expect(response.status).toBe(204);

    const [event] = await readEvents(admin, { action: 'notes:note-created' });
    expect(event).toMatchObject({
      accountId: adminId,
      account: { name: 'Ada Lovelace' },
      app: { name: 'Notes' },
      details: { noteId: 'n-1' },
    });
    const appEvents = await readEvents(admin, { appId: event?.appId ?? '' });
    expect(appEvents.map(({ action }) => action)).toEqual(['notes:note-created', 'app:enrolled']);
    const coreEvents = await readEvents(admin, { appId: 'core' });
    expect(coreEvents.map(({ action }) => action)).toEqual(['account:registered']);
  });

  it("refuses actions outside the app's namespaces", async () => {
    const { token } = await enrollApp();
    for (const action of [
      'account:signed-in',
      'admin:permissions-changed',
      'storage:file-deleted',
      // A namespace of types it does not provide.
      'contacts:contact-created',
    ]) {
      expect((await report(token, { level: 'info', action })).status).toBe(403);
    }
    expect(await readEvents(admin, { level: 'info', action: 'account:signed-in' })).toEqual([]);
  });

  it('requires the token of an enrolled app', async () => {
    const { app } = await enrollApp();
    const action = 'notes:note-created';

    expect((await report(undefined, { level: 'info', action })).status).toBe(401);
    expect((await report('not-a-token', { level: 'info', action })).status).toBe(401);
    // An account's access token is not the app's own.
    const browser = createTestBrowser();
    await register(core, browser, 'grace@example.com', 'Grace Hopper');
    await signInToApp(browser, app);
    const [accountToken] = app.accessTokens();
    expect((await report(accountToken, { level: 'info', action })).status).toBe(401);
  });

  it('validates the report', async () => {
    const { token } = await enrollApp();
    const response = await report(token, { level: 'info', action: 'not an action' });
    expect(response.status).toBe(400);
  });
});

describe('CSRF', () => {
  it('exempts only the reporting path: it is authenticated by tokens, never cookies', async () => {
    const crossSite = { 'content-type': 'text/plain', origin: 'http://evil.test' };

    const reporting = await fetch(core.api(CORE_ACTIVITY_PATHS.reports), {
      method: 'POST',
      headers: crossSite,
      body: '{}',
    });
    expect(reporting.status).toBe(401);

    const reading = await fetch(core.api(ACTIVITY_LOG_API_PATHS.events), {
      method: 'POST',
      headers: crossSite,
      body: '{}',
    });
    expect(reading.status).toBe(403);
  });
});

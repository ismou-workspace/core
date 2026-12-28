import {
  APP_PROTOCOL_PATHS,
  type AppManifest,
  type AppManifestDeclaration,
  type AppSessionState,
  CORE_API_PATHS,
  type EntityProviderList,
} from '@ismou-workspace/contracts';
import {
  CORE_WEB_API_PATHS,
  type EnrolledAppList,
  type EnrollmentReview,
} from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { consumerOf, startProviderApp } from '../../support/entity-consumer';
import { appTokenOf, startTestApp, type TestApp } from '../../support/test-app';
import {
  enrollApp,
  register,
  signInToApp,
  startTestCore,
  type TestCore,
} from '../../support/test-core';

/** An app reading entities of every type. */
const HELPER_MANIFEST: AppManifestDeclaration = {
  id: 'helper',
  name: 'Helper',
  permissions: ['account:read', '*:read'],
  types: [],
};

let core: TestCore;
let admin: TestBrowser;
let accountId: string;
let apps: TestApp[];

beforeEach(async () => {
  core = await startTestCore();
  admin = createTestBrowser();
  accountId = (await register(core, admin, 'ada@example.com')).account.id;
  apps = [];
});

afterEach(async () => {
  for (const app of apps) await app.close();
  await core.close();
});

async function startHelper(manifest: AppManifestDeclaration = HELPER_MANIFEST) {
  const app = await startTestApp(core.url, { manifest });
  apps.push(app);
  return app;
}

async function startNotesStore() {
  const { app } = await startProviderApp(core, admin, 'store', 'Store');
  apps.push(app);
  return app;
}

const permissionsIn = async (app: TestApp) => {
  const session = (await (
    await admin.request(app.endpoint(APP_PROTOCOL_PATHS.session))
  ).json()) as AppSessionState;
  return session.status === 'authenticated' ? session.permissions.toSorted() : [];
};

/** The app sends its manifest, as at each start (a fresh token: a change revokes the old). */
async function sendManifest(app: TestApp, manifest: AppManifest) {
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

describe('a permission on every type', () => {
  it('becomes the permission of each type enrolled, for the consent and the token', async () => {
    await startNotesStore();
    const helper = await startHelper();
    await enrollApp(core, admin, helper);

    expect((await signInToApp(admin, helper)).consentAsked).toBe(true);
    expect(await permissionsIn(helper)).toEqual([
      'account:read',
      'notes.folder:read',
      'notes.note:read',
    ]);
    const notes = await consumerOf(core, helper, accountId).list('notes.note');
    expect(notes.status).toBe(200);

    expect((await signInToApp(admin, helper)).consentAsked).toBe(false);
    // An update keeps the consents its permissions cover.
    await sendManifest(helper, { ...(await helper.manifest()), name: 'Assistant' });
    expect((await signInToApp(admin, helper)).consentAsked).toBe(false);
  });

  it('reaches a type enrolled later at the next sign-in, after a consent to it', async () => {
    const helper = await startHelper();
    await enrollApp(core, admin, helper);
    await signInToApp(admin, helper);
    expect(await permissionsIn(helper)).toEqual(['account:read']);

    await startNotesStore();
    expect((await signInToApp(admin, helper)).consentAsked).toBe(true);
    expect(await permissionsIn(helper)).toEqual([
      'account:read',
      'notes.folder:read',
      'notes.note:read',
    ]);
  });

  it('is warned about in the review', async () => {
    const helper = await startHelper();
    const manifest = await helper.manifest();
    const review = await admin.sendJson(core.api(CORE_WEB_API_PATHS.enrollmentReviews), {
      manifest,
    });
    expect(((await review.json()) as EnrollmentReview).warnings).toContain('any_type_permissions');
  });

  it('asked for by an update, waits for an administrator', async () => {
    const helper = await startHelper({ ...HELPER_MANIFEST, permissions: ['account:read'] });
    await enrollApp(core, admin, helper);
    await sendManifest(helper, {
      ...(await helper.manifest()),
      permissions: HELPER_MANIFEST.permissions,
    });

    const { apps: enrolled } = (await (
      await admin.request(core.api(CORE_WEB_API_PATHS.apps))
    ).json()) as EnrolledAppList;
    expect(enrolled[0]).toMatchObject({
      permissions: ['account:read'],
      pendingUpdate: { permissions: ['account:read', '*:read'] },
    });
  });
});

describe('entity providers', () => {
  const providersOf = async (token: string) => {
    const response = await fetch(core.api(CORE_API_PATHS.entityProviders), {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(200);
    return ((await response.json()) as EntityProviderList).providers;
  };

  it('names who provides each type the token lists, and whether the account allowed each', async () => {
    const store = await startNotesStore();
    const helper = await startHelper();
    await enrollApp(core, admin, helper);
    await signInToApp(admin, helper);
    const token = consumerOf(core, helper, accountId).token;

    expect(await providersOf(token)).toEqual([
      {
        type: 'notes.folder',
        provider: expect.objectContaining({ id: 'store', name: 'Store', consented: false }),
      },
      {
        type: 'notes.note',
        provider: expect.objectContaining({ id: 'store', consented: false }),
      },
    ]);

    await signInToApp(admin, store);
    expect((await providersOf(token)).map(({ provider }) => provider.consented)).toEqual([
      true,
      true,
    ]);
  });

  it('leaves out the types the token cannot list', async () => {
    await startNotesStore();
    const notes = await startTestApp(core.url);
    apps.push(notes);
    await enrollApp(core, admin, notes);
    await signInToApp(admin, notes);

    const providers = await providersOf(consumerOf(core, notes, accountId).token);
    expect(providers.map(({ type }) => type)).toEqual(['notes.note']);
  });
});

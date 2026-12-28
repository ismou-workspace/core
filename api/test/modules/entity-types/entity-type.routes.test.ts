import {
  APP_PROTOCOL_PATHS,
  type AppManifest,
  CORE_API_PATHS,
  type EntityTypeDefinition,
  type EntityTypeList,
  fillPath,
  RETURN_TO_PARAM,
} from '@ismou-workspace/contracts';
import {
  CORE_INTERACTION_PATHS,
  CORE_WEB_API_PATHS,
  type ConsentRequest,
  type EnrolledAppList,
} from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { providerManifest } from '../../support/entity-consumer';
import { createMemoryProviders } from '../../support/memory-providers';
import { appTokenOf, startTestApp, type TestApp } from '../../support/test-app';
import {
  enrollApp,
  register,
  signInToApp,
  startTestCore,
  type TestCore,
} from '../../support/test-core';
import { FOLDER_TYPE, NOTE_TYPE } from '../../support/test-types';

let core: TestCore;
let admin: TestBrowser;
let apps: TestApp[];

beforeEach(async () => {
  core = await startTestCore();
  admin = createTestBrowser();
  apps = [];
  await register(core, admin, 'ada@example.com');
});

afterEach(async () => {
  for (const app of apps) await app.close();
  await core.close();
});

/** An app declaring `types`, providing folders and notes. */
async function startApp(id: string, types: EntityTypeDefinition[] = [FOLDER_TYPE, NOTE_TYPE]) {
  const app = await startTestApp(core.url, {
    manifest: { ...providerManifest(id, id), types },
    providers: createMemoryProviders().providers,
  });
  apps.push(app);
  return app;
}

/** Version 2 of the folder: one more translation. */
const FOLDER_V2: EntityTypeDefinition = {
  ...FOLDER_TYPE,
  version: 2,
  messages: { ...FOLDER_TYPE.messages, fr: { ...FOLDER_TYPE.messages.en, name: 'Dossier' } },
} as EntityTypeDefinition;

/** Version 1 of the folder, changed: a conflict. */
const FOLDER_CHANGED: EntityTypeDefinition = {
  ...FOLDER_TYPE,
  permissions: { read: null, write: 'read', share: 'write' },
};

const readTypes = async (browser: TestBrowser) =>
  ((await (await browser.request(core.api(CORE_API_PATHS.entityTypes))).json()) as EntityTypeList)
    .types;

const sendManifest = async (app: TestApp, manifest: AppManifest) =>
  fetch(core.api(CORE_API_PATHS.appManifest), {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${await appTokenOf(app)}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(manifest),
  });

describe('the entity types', () => {
  it('merges the types enrolled apps declare, keeping the highest version', async () => {
    await enrollApp(core, admin, await startApp('notes'));
    expect(await readTypes(admin)).toEqual([FOLDER_TYPE, NOTE_TYPE]);

    const newer = await startApp('jotter', [FOLDER_V2, NOTE_TYPE]);
    const enrolled = await enrollApp(core, admin, newer);
    expect(enrolled.types).toEqual([FOLDER_V2, NOTE_TYPE]);
    expect(enrolled.provides).toEqual({
      [FOLDER_TYPE.id]: { operations: ['list', 'read', 'create', 'update', 'delete'], tools: [] },
      [NOTE_TYPE.id]: {
        operations: [
          'list',
          'read',
          'create',
          'update',
          'delete',
          'stream',
          'attachment',
          'summary',
        ],
        tools: ['rename', 'add', 'jot'],
      },
    });
    expect(await readTypes(admin)).toEqual([FOLDER_V2, NOTE_TYPE]);

    // Apps' servers read them for their accounts, like the launcher.
    const browser = createTestBrowser();
    await register(core, browser, 'grace@example.com');
    await signInToApp(browser, newer);
    const [token] = newer.accessTokens();
    const relayed = await fetch(core.api(CORE_API_PATHS.entityTypes), {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(relayed.status).toBe(200);
    expect((await fetch(core.api(CORE_API_PATHS.entityTypes))).status).toBe(401);
  });

  it('refuses a manifest declaring a type differently at the same version', async () => {
    await enrollApp(core, admin, await startApp('notes'));
    const conflicting = await startApp('other', [FOLDER_CHANGED, NOTE_TYPE]);
    const manifest = await conflicting.manifest();

    const review = await admin.sendJson(core.api(CORE_WEB_API_PATHS.enrollmentReviews), {
      manifest,
    });
    expect(review.status).toBe(409);
    expect(await review.text()).toContain(FOLDER_TYPE.id);
    expect((await admin.sendJson(core.api(CORE_WEB_API_PATHS.apps), { manifest })).status).toBe(
      409,
    );
  });

  it('keeps new types of an update pending, and refuses conflicting ones', async () => {
    const notes = await startApp('notes');
    await enrollApp(core, admin, notes);
    await enrollApp(core, admin, await startApp('jotter'));
    const manifest = await notes.manifest();

    expect((await sendManifest(notes, { ...manifest, types: [FOLDER_V2, NOTE_TYPE] })).status).toBe(
      204,
    );
    const { apps: listed } = (await (
      await admin.request(core.api(CORE_WEB_API_PATHS.apps))
    ).json()) as EnrolledAppList;
    expect(listed[0]?.pendingUpdate?.types).toEqual([FOLDER_V2, NOTE_TYPE]);
    // Pending updates are no part of the merged types.
    expect((await readTypes(admin))[0]).toEqual(FOLDER_TYPE);

    const approved = await admin.request(
      core.api(fillPath(CORE_WEB_API_PATHS.appPendingUpdate, { appId: 'notes' })),
      { method: 'POST' },
    );
    expect(approved.status).toBe(200);
    expect((await readTypes(admin))[0]).toEqual(FOLDER_V2);

    const conflict = await sendManifest(notes, { ...manifest, types: [FOLDER_CHANGED, NOTE_TYPE] });
    expect(conflict.status).toBe(409);
  });

  it('shows the consent screen the types of the permissions asked, and what the app provides', async () => {
    const app = await startTestApp(core.url, {
      manifest: {
        ...providerManifest('notes', 'Notes'),
        permissions: ['account:read', 'notes.note:read'],
      },
      providers: createMemoryProviders().providers,
    });
    apps.push(app);
    await enrollApp(core, admin, app);

    const started = await admin.navigate(
      `${app.endpoint(APP_PROTOCOL_PATHS.signIn)}?${RETURN_TO_PARAM}=${encodeURIComponent('/')}`,
    );
    const consentPage = new URL(started.url);
    const uid = consentPage.pathname.match(/^\/consent\/([^/]+)$/)?.[1] ?? '';
    const request = (await (
      await admin.request(
        new URL(fillPath(CORE_INTERACTION_PATHS.consentRequest, { uid }), consentPage).href,
      )
    ).json()) as ConsentRequest;

    expect(request).toMatchObject({
      permissions: ['account:read', 'notes.note:read'],
      types: [NOTE_TYPE],
      provides: [FOLDER_TYPE.id, NOTE_TYPE.id],
    });
  });
});

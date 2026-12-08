import {
  APP_PROTOCOL_PATHS,
  CORE_API_PATHS,
  ENTITY_GRANT,
  type EntityGrantTarget,
  fillPath,
} from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { appConsents } from '../../../src/modules/consents/app-consent.entity';
import {
  consumerOf,
  type EntityAddress,
  type ProviderApp,
  startProviderApp,
} from '../../support/entity-consumer';
import type { StoredEntity } from '../../support/memory-providers';
import {
  ENTITY_GRANT_PATH,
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
import { FOLDER_TYPE, NOTE_TYPE } from '../../support/test-types';

let core: TestCore;
let ada: TestBrowser;
let grace: TestBrowser;
let adaId: string;
let graceId: string;
let notes: ProviderApp;
let apps: TestApp[];

beforeEach(async () => {
  core = await startTestCore();
  ada = createTestBrowser();
  grace = createTestBrowser();
  adaId = (await register(core, ada, 'ada@example.com')).account.id;
  graceId = (await register(core, grace, 'grace@example.com', 'Grace Hopper')).account.id;
  notes = await startProviderApp(core, ada, 'notes', 'Notes');
  apps = [notes.app];
  await signInToApp(ada, notes.app);
  await signInToApp(grace, notes.app);
});

afterEach(async () => {
  for (const app of apps) await app.close();
  await core.close();
});

const at = ({ type, ownerId, id }: StoredEntity): EntityAddress => ({
  type,
  providerId: 'notes',
  ownerId,
  id,
});

const targetOf = (entity: StoredEntity, via: StoredEntity | null = null): EntityGrantTarget => ({
  ...at(entity),
  via: via && { type: via.type, id: via.id },
});

/** A folder of Ada's holding two notes. */
function seed() {
  const folder = notes.store.seed({
    type: FOLDER_TYPE.id,
    ownerId: adaId,
    parentId: null,
    data: { name: 'Work' },
  });
  const note = (title: string) =>
    notes.store.seed({ type: NOTE_TYPE.id, ownerId: adaId, parentId: folder.id, data: { title } });
  return { folder, note: note('Plans'), other: note('Other') };
}

interface Grant {
  accessToken: string;
  expiresAt: string;
}

/** The app's server exchanging the browser's session for a grant (`platform.entityGrants`). */
async function exchange(
  browser: TestBrowser,
  target: EntityGrantTarget,
  permissions: string[],
  app: TestApp = notes.app,
) {
  return browser.sendJson(app.endpoint(ENTITY_GRANT_PATH), { target, permissions });
}

async function grantOf(browser: TestBrowser, target: EntityGrantTarget, permissions: string[]) {
  const response = await exchange(browser, target, permissions);
  if (response.status !== 200) throw new Error(`No grant (${response.status}).`);
  return (await response.json()) as Grant;
}

/** The token request an app sends, as RFC 8693 words it. */
const exchangeForm = (subjectToken: string, target: EntityGrantTarget, scope: string) => ({
  grant_type: ENTITY_GRANT.grantType,
  subject_token: subjectToken,
  subject_token_type: ENTITY_GRANT.tokenType,
  requested_token_type: ENTITY_GRANT.tokenType,
  scope,
  [ENTITY_GRANT.entityParam]: JSON.stringify(target),
});

async function refusalOf(response: Response) {
  return { status: response.status, error: ((await response.json()) as { error: string }).error };
}

const withGrant = (token: string, path: string, method = 'GET', body?: unknown) =>
  fetch(core.api(path), {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body !== undefined && { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const entityPath = ({ type, providerId, ownerId, id }: EntityAddress) =>
  fillPath(CORE_API_PATHS.entity, { type, providerId, ownerId, entityId: id });

describe('entity grants', () => {
  it("exchange an account's token for a grant of one entity, lasting hours", async () => {
    const { note } = seed();
    const before = Date.now();

    const { accessToken, expiresAt } = await grantOf(ada, targetOf(note), [
      'notes.note:read',
      'notes.note:write',
    ]);

    expect(accessToken).not.toBe(notes.app.accessTokenOf(adaId));
    const lasts = new Date(expiresAt).getTime() - before;
    expect(lasts).toBeGreaterThan((ENTITY_GRANT.ttlSeconds - 60) * 1000);
    expect(lasts).toBeLessThanOrEqual((ENTITY_GRANT.ttlSeconds + 60) * 1000);
  });

  it("reach that entity's calls only, within the permissions granted", async () => {
    const { folder, note, other } = seed();
    const { accessToken } = await grantOf(ada, targetOf(note), ['notes.note:read']);
    const operation = fillPath(CORE_API_PATHS.entityOperation, {
      type: NOTE_TYPE.id,
      providerId: 'notes',
      ownerId: adaId,
      entityId: note.id,
      operation: 'summary',
    });

    expect((await withGrant(accessToken, entityPath(at(note)))).status).toBe(200);
    expect((await withGrant(accessToken, operation)).status).toBe(200);
    expect((await withGrant(accessToken, entityPath(at(note)), 'PATCH', {})).status).toBe(403);
    expect((await withGrant(accessToken, entityPath(at(other)))).status).toBe(403);
    expect((await withGrant(accessToken, entityPath(at(folder)))).status).toBe(403);
    for (const path of [
      fillPath(CORE_API_PATHS.entities, { type: NOTE_TYPE.id }),
      fillPath(CORE_API_PATHS.entityShares, {
        type: NOTE_TYPE.id,
        providerId: 'notes',
        ownerId: adaId,
        entityId: note.id,
      }),
      CORE_API_PATHS.entityTypes,
      CORE_API_PATHS.launcher,
    ]) {
      expect((await withGrant(accessToken, path)).status, path).toBe(403);
    }
  });

  it('write the entity when granted to', async () => {
    const { note } = seed();
    const { accessToken } = await grantOf(ada, targetOf(note), [
      'notes.note:read',
      'notes.note:write',
    ]);

    const updated = await withGrant(accessToken, entityPath(at(note)), 'PATCH', { title: 'New' });

    expect(updated.status).toBe(200);
    expect(note.data).toEqual({ title: 'New' });
  });

  it('reach a shared entity through its share, while the share lasts', async () => {
    const { folder, note } = seed();
    const asAda = consumerOf(core, notes.app, adaId);
    await asAda.share(at(folder), graceId, { permissions: ['read'] });
    const { accessToken } = await grantOf(grace, targetOf(note, folder), ['notes.note:read']);

    expect((await withGrant(accessToken, entityPath(at(note)))).status).toBe(200);

    await asAda.unshare(at(folder), graceId);
    expect((await withGrant(accessToken, entityPath(at(note)))).status).toBe(404);
  });

  it('are refused for an entity the account does not reach, or beyond what it holds', async () => {
    const { folder, note } = seed();

    expect((await exchange(grace, targetOf(note), ['notes.note:read'])).status).toBe(403);
    await consumerOf(core, notes.app, adaId).share(at(folder), graceId, {
      permissions: ['read'],
    });
    expect((await exchange(grace, targetOf(note, folder), ['notes.note:write'])).status).toBe(403);
    expect(
      await refusalOf(
        await notes.app.tokenRequest(
          exchangeForm(notes.app.accessTokenOf(graceId), targetOf(note), 'notes.note:read'),
        ),
      ),
    ).toEqual({ status: 400, error: 'invalid_target' });
  });

  it("are refused for another app's token, an unknown one, or a grant", async () => {
    const { note } = seed();
    const jotter = await startProviderApp(core, ada, 'jotter', 'Jotter');
    apps.push(jotter.app);
    const adaToken = notes.app.accessTokenOf(adaId);
    const { accessToken } = await grantOf(ada, targetOf(note), ['notes.note:read']);

    for (const subject of [adaToken, 'not-a-token']) {
      const response = await jotter.app.tokenRequest(
        exchangeForm(subject, targetOf(note), 'notes.note:read'),
      );
      expect(await refusalOf(response)).toEqual({ status: 400, error: 'invalid_request' });
    }
    const fromGrant = await notes.app.tokenRequest(
      exchangeForm(accessToken, targetOf(note), 'notes.note:read'),
    );
    expect(await refusalOf(fromGrant)).toEqual({ status: 400, error: 'invalid_request' });
  });

  it("are refused beyond the token's scope", async () => {
    const { note } = seed();
    const reader = await startTestApp(core.url, {
      manifest: { ...SAMPLE_MANIFEST, id: 'reader', permissions: ['notes.note:read'] },
    });
    apps.push(reader);
    await enrollApp(core, ada, reader);
    await signInToApp(ada, reader);

    for (const scope of ['notes.note:write', 'directory:read', '']) {
      const response = await reader.tokenRequest(
        exchangeForm(reader.accessTokenOf(adaId), targetOf(note), scope),
      );
      expect(await refusalOf(response), scope).toEqual({ status: 400, error: 'invalid_scope' });
    }
  });

  it('outlive the account signing out', async () => {
    const { note } = seed();
    const { accessToken } = await grantOf(ada, targetOf(note), ['notes.note:read']);

    const signOut = await ada.request(notes.app.endpoint(APP_PROTOCOL_PATHS.signOut), {
      method: 'POST',
    });
    const { redirectTo } = (await signOut.json()) as { redirectTo: string };
    await ada.submitFirstForm(await ada.navigate(redirectTo), { logout: 'yes' });
    expect(notes.app.sessionCount()).toBe(1);

    expect((await withGrant(accessToken, entityPath(at(note)))).status).toBe(200);
  });

  it('end with the consent they rest on', async () => {
    const { note } = seed();
    const { accessToken } = await grantOf(ada, targetOf(note), ['notes.note:read']);

    core.database
      .delete(appConsents)
      .where(and(eq(appConsents.accountId, adaId), eq(appConsents.appId, 'notes')))
      .run();

    expect((await withGrant(accessToken, entityPath(at(note)))).status).toBe(401);
  });

  it('end with the app', async () => {
    const { note } = seed();
    const { accessToken } = await grantOf(ada, targetOf(note), ['notes.note:read']);

    await ada.request(core.api(fillPath(CORE_WEB_API_PATHS.app, { appId: 'notes' })), {
      method: 'DELETE',
    });

    expect((await withGrant(accessToken, entityPath(at(note)))).status).toBe(401);
  });
});

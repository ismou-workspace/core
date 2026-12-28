import {
  CORE_API_PATHS,
  ENTITY_PARAMS,
  type EntityPointer,
  fillPath,
  formatPointer,
} from '@ismou-workspace/contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  consumerOf,
  type EntityAddress,
  type ProviderApp,
  startProviderApp,
} from '../../support/entity-consumer';
import { type HandlerApp, startHandlerApp, viewerManifest } from '../../support/handler-app';
import type { StoredEntity } from '../../support/memory-providers';
import { appTokenOf, type TestApp } from '../../support/test-app';
import { register, signInToApp, startTestCore, type TestCore } from '../../support/test-core';
import { FOLDER_TYPE, NOTE_TYPE } from '../../support/test-types';

let core: TestCore;
let ada: TestBrowser;
let grace: TestBrowser;
let adaId: string;
let graceId: string;
let notes: ProviderApp;
let viewer: HandlerApp;
let apps: TestApp[];

beforeEach(async () => {
  core = await startTestCore();
  ada = createTestBrowser();
  grace = createTestBrowser();
  adaId = (await register(core, ada, 'ada@example.com')).account.id;
  graceId = (await register(core, grace, 'grace@example.com', 'Grace Hopper')).account.id;
  notes = await startProviderApp(core, ada, 'notes', 'Notes');
  viewer = await startHandlerApp(core, ada);
  apps = [notes.app, viewer.app];
  await signInToApp(ada, notes.app);
  await signInToApp(ada, viewer.app);
  await signInToApp(grace, notes.app);
});

afterEach(async () => {
  for (const app of apps) await app.close();
  await core.close();
});

const at = ({ type, ownerId, id }: StoredEntity, providerId = 'notes'): EntityAddress => ({
  type,
  providerId,
  ownerId,
  id,
});

const pointer = ({ type, id }: StoredEntity): EntityPointer => ({ type, id });

/** Ada's folder, holding a rich note. */
function seedNote(ownerId = adaId, title = 'Plans') {
  const folder = notes.store.seed({
    type: FOLDER_TYPE.id,
    ownerId,
    parentId: null,
    data: { name: 'Work' },
  });
  const note = notes.store.seed({
    type: NOTE_TYPE.id,
    ownerId,
    parentId: folder.id,
    data: { title },
  });
  return { folder, note };
}

interface ActOptions {
  action?: string;
  query?: Record<string, string>;
  via?: EntityPointer;
}

/** Asks the core for an action on the entity, with `token` (an account's, or an app's own). */
function act(
  token: string,
  entity: EntityAddress,
  { action = 'preview', query = { kind: 'rich' }, via }: ActOptions = {},
) {
  const params = new URLSearchParams(query);
  if (via) params.set(ENTITY_PARAMS.via, formatPointer(via));
  const path = fillPath(CORE_API_PATHS.entityAction, {
    type: entity.type,
    providerId: entity.providerId,
    ownerId: entity.ownerId,
    entityId: entity.id,
    action,
  });
  return fetch(`${core.api(path)}?${params}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, accept: 'image/*' },
  });
}

/** A call to the core with a grant the handling app received. */
const withGrant = (token: string, path: string, method = 'GET') =>
  fetch(core.api(path), { method, headers: { authorization: `Bearer ${token}` } });

const entityPath = ({ type, providerId, ownerId, id }: EntityAddress) =>
  fillPath(CORE_API_PATHS.entity, { type, providerId, ownerId, entityId: id });

describe('server actions', () => {
  it("run at the handling app for a consumer's account, passing its answer on inert", async () => {
    const { note } = seedNote();

    const response = await act(consumerOf(core, notes.app, adaId).token, at(note));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('content-security-policy')).toMatch(/sandbox/);
    expect(await response.text()).toBe('Viewer picture of Plans');
    const [handled] = viewer.calls;
    expect(handled?.accept).toBe('image/*');
    expect(handled?.call).toMatchObject({
      callerAppId: 'notes',
      kind: 'rich',
      entity: { ...at(note), via: null },
    });
  });

  it("give the handling app a grant reaching that entity's content only", async () => {
    const { folder, note } = seedNote();
    const other = notes.store.seed({
      type: NOTE_TYPE.id,
      ownerId: adaId,
      parentId: folder.id,
      data: { title: 'Other' },
    });
    await act(consumerOf(core, notes.app, adaId).token, at(note));
    const token = viewer.calls[0]?.call.grant.accessToken ?? '';
    const content = fillPath(CORE_API_PATHS.entityOperation, {
      type: NOTE_TYPE.id,
      providerId: 'notes',
      ownerId: adaId,
      entityId: note.id,
      operation: 'attachment',
    });

    expect((await withGrant(token, content)).status).toBe(200);
    expect((await withGrant(token, entityPath(at(other)))).status).toBe(403);
    expect((await withGrant(token, entityPath(at(folder)))).status).toBe(403);
    // `read` only: the action's permission.
    expect((await withGrant(token, entityPath(at(note)), 'DELETE')).status).toBe(403);
    expect(
      (await withGrant(token, fillPath(CORE_API_PATHS.entities, { type: NOTE_TYPE.id }))).status,
    ).toBe(403);
  });

  it('run for the provider as itself, for the owner, on its own entities only', async () => {
    const { note } = seedNote();
    const jotter = await startProviderApp(core, ada, 'jotter', 'Jotter');
    apps.push(jotter.app);

    const response = await act(await appTokenOf(notes.app), at(note));

    expect(response.status).toBe(200);
    expect(viewer.calls[0]?.call).toMatchObject({ callerAppId: 'notes', entity: at(note) });
    expect((await act(await appTokenOf(jotter.app), at(note))).status).toBe(403);
  });

  it('run for an account the entity is shared with, through the share', async () => {
    const { folder, note } = seedNote();
    const asGrace = consumerOf(core, notes.app, graceId);

    expect((await act(asGrace.token, at(note), { via: pointer(folder) })).status).toBe(404);

    await consumerOf(core, notes.app, adaId).share(at(folder), graceId, { permissions: ['read'] });
    const response = await act(asGrace.token, at(note), { via: pointer(folder) });

    expect(response.status).toBe(200);
    expect(viewer.calls[0]?.call.entity).toEqual({ ...at(note), via: pointer(folder) });
    const token = viewer.calls[0]?.call.grant.accessToken ?? '';
    expect((await withGrant(token, entityPath(at(note)))).status).toBe(200);
  });

  it("need the owner's consent to the handling app", async () => {
    // Grace never signed in to the viewer.
    const { note } = seedNote(graceId);

    const response = await act(consumerOf(core, notes.app, graceId).token, at(note));

    expect(response.status).toBe(409);
    expect(viewer.calls).toEqual([]);
  });

  it('go to the app asked for, or the first handling the kind', async () => {
    const lens = await startHandlerApp(core, ada, viewerManifest('lens', 'Lens'));
    apps.push(lens.app);
    await signInToApp(ada, lens.app);
    const { note } = seedNote();
    const token = consumerOf(core, notes.app, adaId).token;

    expect(await (await act(token, at(note))).text()).toBe('Viewer picture of Plans');
    const asked = await act(token, at(note), { query: { kind: 'rich', app: 'lens' } });
    expect(await asked.text()).toBe('Lens picture of Plans');
  });

  it('refuse what no app handles, page actions and unknown actions', async () => {
    const { note } = seedNote();
    const token = consumerOf(core, notes.app, adaId).token;

    expect((await act(token, at(note), { query: { kind: 'plain' } })).status).toBe(404);
    expect((await act(token, at(note), { query: { kind: 'rich', app: 'notes' } })).status).toBe(
      404,
    );
    expect((await act(token, at(note), { action: 'open' })).status).toBe(404);
    expect((await act(token, at(note), { action: 'print' })).status).toBe(404);
    expect((await act(token, at(note), { query: {} })).status).toBe(400);
    expect(viewer.calls).toEqual([]);
  });

  it("relay the handling app's refusals, and turn its failures into a 502", async () => {
    const token = consumerOf(core, notes.app, adaId).token;

    expect((await act(token, at(seedNote(adaId, 'refused').note))).status).toBe(422);
    expect((await act(token, at(seedNote(adaId, 'broken').note))).status).toBe(502);
  });
});

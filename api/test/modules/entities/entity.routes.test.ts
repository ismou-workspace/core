import {
  APP_PROTOCOL_PATHS,
  CORE_API_PATHS,
  type EntityList,
  type EntityResult,
  fillPath,
} from '@ismou-workspace/contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  consumerOf,
  type EntityAddress,
  type ProviderApp,
  startProviderApp,
} from '../../support/entity-consumer';
import type { MemoryProviders, StoredEntity } from '../../support/memory-providers';
import { SAMPLE_MANIFEST, startTestApp, type TestApp } from '../../support/test-app';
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

/** A second provider of the same types, which Ada allows and Grace never signed in to. */
async function startJotter(): Promise<ProviderApp> {
  const jotter = await startProviderApp(core, ada, 'jotter', 'Jotter');
  apps.push(jotter.app);
  await signInToApp(ada, jotter.app);
  return jotter;
}

const folder = (store: MemoryProviders, ownerId: string, name: string) =>
  store.seed({ type: FOLDER_TYPE.id, ownerId, parentId: null, data: { name } });

const note = (store: MemoryProviders, parent: StoredEntity, title: string) =>
  store.seed({ type: NOTE_TYPE.id, ownerId: parent.ownerId, parentId: parent.id, data: { title } });

const at = (providerId: string, { type, ownerId, id }: StoredEntity): EntityAddress => ({
  type,
  providerId,
  ownerId,
  id,
});

const pointer = ({ type, id }: StoredEntity) => ({ type, id });

const ALL = ['read', 'write', 'share'];

const STANDARD = ['list', 'read', 'create', 'update', 'delete'];

const summaryOf = (
  app: TestApp,
  name: string,
  consented: boolean,
  { available = true, operations = STANDARD } = {},
) => ({
  id: app.id,
  name,
  url: app.url,
  iconUrl: app.endpoint(APP_PROTOCOL_PATHS.icon),
  operations,
  available,
  consented,
  external: false,
  active: true,
  writable: true,
});

describe('lists', () => {
  it('gathers the own entities of every provider the account allowed, naming them', async () => {
    const jotter = await startJotter();
    const mine = folder(notes.store, adaId, 'Mine');
    const elsewhere = folder(jotter.store, adaId, 'Elsewhere');
    folder(notes.store, graceId, 'Not mine');

    const response = await consumerOf(core, notes.app, adaId).list(FOLDER_TYPE.id, {
      search: 'mi',
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const list = (await response.json()) as EntityList;
    expect(list.providers).toEqual([
      summaryOf(notes.app, 'Notes', true),
      summaryOf(jotter.app, 'Jotter', true),
    ]);
    expect(list.entities).toEqual([
      {
        type: FOLDER_TYPE.id,
        providerId: 'notes',
        ownerId: adaId,
        id: mine.id,
        parent: null,
        url: null,
        createdAt: null,
        updatedAt: null,
        data: { name: 'Mine' },
        place: null,
        access: { permissions: ALL, via: null },
      },
      expect.objectContaining({ providerId: 'jotter', id: elsewhere.id }),
    ]);
    // Each provider answered for Ada alone, through the consumer app, with what it was given.
    expect(notes.store.calls).toEqual([
      expect.objectContaining({
        operation: 'list',
        ownerId: adaId,
        actorId: adaId,
        appId: 'notes',
        within: undefined,
        params: { search: 'mi' },
      }),
    ]);
  });

  it('names a provider as it shows for the type, and tells when it offers the account nothing', async () => {
    const bridge = await startProviderApp(core, ada, 'bridge', 'Bridge', {
      providers: { [FOLDER_TYPE.id]: { name: 'Bridge Folders', icon: '/icons/folders.svg' } },
    });
    apps.push(bridge.app);
    await signInToApp(ada, bridge.app);
    const folders = bridge.store.providers[FOLDER_TYPE.id];
    if (!folders) throw new Error('No folders provider.');
    folders.active = (call) => call.ownerId !== adaId;

    const list = (await (
      await consumerOf(core, notes.app, adaId).list(FOLDER_TYPE.id)
    ).json()) as EntityList;
    const notesList = (await (
      await consumerOf(core, notes.app, adaId).list(NOTE_TYPE.id)
    ).json()) as EntityList;

    expect(list.providers.find(({ id }) => id === 'bridge')).toEqual({
      ...summaryOf(bridge.app, 'Bridge Folders', true),
      iconUrl: bridge.app.endpoint('/icons/folders.svg'),
      active: false,
    });
    // Its own name and icon, and active, where it shows no other.
    expect(notesList.providers.find(({ id }) => id === 'bridge')).toEqual(
      summaryOf(bridge.app, 'Bridge', true, {
        operations: [...STANDARD, 'stream', 'attachment', 'summary'],
      }),
    );
  });

  it('asks only the providers the filter selects', async () => {
    const jotter = await startJotter();
    folder(notes.store, adaId, 'Here');
    folder(jotter.store, adaId, 'There');
    const consumer = consumerOf(core, notes.app, adaId);

    const only = (await (
      await consumer.list(FOLDER_TYPE.id, { only: 'jotter' })
    ).json()) as EntityList;
    expect(only.providers.map(({ id }) => id)).toEqual(['jotter']);
    expect(only.entities.map(({ data }) => data)).toEqual([{ name: 'There' }]);

    const except = (await (
      await consumer.list(FOLDER_TYPE.id, { except: 'jotter' })
    ).json()) as EntityList;
    expect(except.entities.map(({ data }) => data)).toEqual([{ name: 'Here' }]);
    expect(notes.store.calls.at(-1)?.params).toEqual({});
  });

  it('calls a provider for an owner only while the owner allows it', async () => {
    const jotter = await startJotter();
    const shared = folder(jotter.store, adaId, 'Shared');
    const graceConsumer = consumerOf(core, notes.app, graceId);

    const before = (await (await graceConsumer.list(FOLDER_TYPE.id)).json()) as EntityList;
    expect(before.providers).toEqual([
      summaryOf(notes.app, 'Notes', true),
      summaryOf(jotter.app, 'Jotter', false),
    ]);
    expect(jotter.store.calls).toEqual([]);
    // Grace never allowed the jotter: it stores nothing of hers.
    const refused = await graceConsumer.create(FOLDER_TYPE.id, 'jotter', { name: 'New' });
    expect(refused.status).toBe(409);

    // Ada's consent is what lets the jotter serve her folder to Grace.
    const share = await consumerOf(core, notes.app, adaId).share(at('jotter', shared), graceId, {
      permissions: ['read'],
    });
    expect(share.status).toBe(200);
    const after = (await (await graceConsumer.list(FOLDER_TYPE.id)).json()) as EntityList;
    expect(after.entities).toEqual([
      expect.objectContaining({
        providerId: 'jotter',
        ownerId: adaId,
        id: shared.id,
        access: { permissions: ['read'], via: pointer(shared) },
      }),
    ]);
    expect(jotter.store.calls.at(-1)).toMatchObject({
      operation: 'list',
      ownerId: adaId,
      actorId: graceId,
      within: pointer(shared),
    });
  });

  it('keeps answering when a provider fails, which is unavailable', async () => {
    const jotter = await startJotter();
    folder(notes.store, adaId, 'Here');
    const there = folder(jotter.store, adaId, 'There');
    jotter.store.failWith(500);
    const consumer = consumerOf(core, notes.app, adaId);

    const list = (await (await consumer.list(FOLDER_TYPE.id)).json()) as EntityList;
    expect(list.providers.map(({ id, available }) => ({ id, available }))).toEqual([
      { id: 'notes', available: true },
      { id: 'jotter', available: false },
    ]);
    expect(list.entities.map(({ data }) => data)).toEqual([{ name: 'Here' }]);

    expect((await consumer.read(at('jotter', there))).status).toBe(502);
    jotter.store.failWith(409);
    const refused = await consumer.read(at('jotter', there));
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ error: { message: 'Failing with 409.' } });
  });
});

describe('who calls', () => {
  it('takes apps acting for an account only, within the scope it was granted', async () => {
    const path = fillPath(CORE_API_PATHS.entities, { type: NOTE_TYPE.id });
    // The core's own browser session reaches entities as Artemis does, asking no consent.
    expect((await ada.request(core.api(path))).status).toBe(200);
    expect((await fetch(core.api(path))).status).toBe(401);

    const sample = await startTestApp(core.url, { manifest: { ...SAMPLE_MANIFEST, id: 'sample' } });
    apps.push(sample);
    await enrollApp(core, ada, sample);
    await signInToApp(ada, sample);
    const consumer = consumerOf(core, sample, adaId);
    note(notes.store, folder(notes.store, adaId, 'Folder'), 'Note');

    // It was granted notes, not folders.
    expect((await consumer.list(FOLDER_TYPE.id)).status).toBe(403);
    const list = (await (await consumer.list(NOTE_TYPE.id)).json()) as EntityList;
    expect(list.entities).toHaveLength(1);
    expect(notes.store.calls.at(-1)).toMatchObject({ appId: 'sample', ownerId: adaId });

    expect((await consumer.list('notes.page')).status).toBe(404);
    const unknown = await consumer.read({
      type: NOTE_TYPE.id,
      providerId: 'nope',
      ownerId: adaId,
      id: 'x',
    });
    expect(unknown.status).toBe(404);
  });
});

describe('one entity', () => {
  let ownFolder: StoredEntity;
  let otherFolder: StoredEntity;
  let first: StoredEntity;
  let second: StoredEntity;
  let elsewhere: StoredEntity;

  beforeEach(() => {
    ownFolder = folder(notes.store, adaId, 'Shared');
    otherFolder = folder(notes.store, adaId, 'Private');
    first = note(notes.store, ownFolder, 'First');
    second = note(notes.store, ownFolder, 'Second');
    elsewhere = note(notes.store, otherFolder, 'Elsewhere');
  });

  const adaConsumer = () => consumerOf(core, notes.app, adaId);
  const graceConsumer = () => consumerOf(core, notes.app, graceId);
  const shareWithGrace = async (entity: StoredEntity, permissions: string[]) => {
    const response = await adaConsumer().share(at('notes', entity), graceId, { permissions });
    expect(response.status).toBe(200);
  };

  it('reaches what is shared, through its share, within it', async () => {
    await shareWithGrace(ownFolder, ['read']);
    const via = pointer(ownFolder);

    const list = (await (await graceConsumer().list(NOTE_TYPE.id)).json()) as EntityList;
    expect(
      list.entities.map(({ id, ownerId, parent, access }) => ({ id, ownerId, parent, access })),
    ).toEqual([
      { id: first.id, ownerId: adaId, parent: via, access: { permissions: ['read'], via } },
      { id: second.id, ownerId: adaId, parent: via, access: { permissions: ['read'], via } },
    ]);
    // Lists run in parallel: Grace's own, and Ada's within the share.
    expect(
      notes.store.calls.find((call) => call.operation === 'list' && call.ownerId === adaId),
    ).toMatchObject({
      operation: 'list',
      actorId: graceId,
      appId: 'notes',
      within: via,
    });

    const read = await graceConsumer().read(at('notes', first), via);
    expect(read.status).toBe(200);
    expect(((await read.json()) as EntityResult).entity.access).toEqual({
      permissions: ['read'],
      via,
    });
    // Without its share, or outside of it, the entity is out of reach.
    expect((await graceConsumer().read(at('notes', first))).status).toBe(404);
    expect((await graceConsumer().read(at('notes', elsewhere), via)).status).toBe(404);
    // Reading is all the share allows.
    expect(
      (await graceConsumer().update(at('notes', first), { title: 'Mine' }, { via })).status,
    ).toBe(403);
    const unrelated = await graceConsumer().read(at('notes', first), {
      type: 'notes.page',
      id: 'x',
    });
    expect(unrelated.status).toBe(400);
  });

  it('unites the shares reaching one entity', async () => {
    await shareWithGrace(ownFolder, ['read']);
    await shareWithGrace(first, ['write']);

    const list = (await (await graceConsumer().list(NOTE_TYPE.id)).json()) as EntityList;
    expect(list.entities.map(({ id, access }) => ({ id, access }))).toEqual([
      { id: first.id, access: { permissions: ['read', 'write'], via: pointer(ownFolder) } },
      { id: second.id, access: { permissions: ['read'], via: pointer(ownFolder) } },
    ]);

    // Its own share needs no `via`, and the call stays within the note.
    const updated = await graceConsumer().update(at('notes', first), { title: 'Renamed' });
    expect(updated.status).toBe(200);
    expect(((await updated.json()) as EntityResult).entity.data).toEqual({ title: 'Renamed' });
    expect(notes.store.calls.at(-1)).toMatchObject({ operation: 'update', within: pointer(first) });
  });

  it('creates in a parent the account may write to, for the parent’s owner', async () => {
    await shareWithGrace(ownFolder, ['write']);
    const parent = { ownerId: adaId, id: ownFolder.id };

    const created = await graceConsumer().create(
      NOTE_TYPE.id,
      'notes',
      { title: 'From Grace' },
      { parent, via: pointer(ownFolder) },
    );
    expect(created.status).toBe(201);
    const { provider, entity } = (await created.json()) as EntityResult;
    expect(provider).toEqual(
      summaryOf(notes.app, 'Notes', true, {
        operations: [...STANDARD, 'stream', 'attachment', 'summary'],
      }),
    );
    expect(entity).toMatchObject({
      providerId: 'notes',
      ownerId: adaId,
      parent: pointer(ownFolder),
      data: { title: 'From Grace' },
      access: { permissions: ['read', 'write'], via: pointer(ownFolder) },
    });
    expect(notes.store.calls.at(-1)).toMatchObject({
      operation: 'create',
      ownerId: adaId,
      actorId: graceId,
      within: pointer(ownFolder),
    });
    expect(notes.store.entities.find(({ id }) => id === entity.id)).toMatchObject({
      ownerId: adaId,
      parentId: ownFolder.id,
    });

    // A share of the parent itself needs no `via`; reading it is not writing in it.
    expect(
      (await graceConsumer().create(NOTE_TYPE.id, 'notes', { title: 'Again' }, { parent })).status,
    ).toBe(201);
    await shareWithGrace(otherFolder, ['read']);
    const inReadOnly = { ownerId: adaId, id: otherFolder.id };
    expect(
      (await graceConsumer().create(NOTE_TYPE.id, 'notes', { title: 'No' }, { parent: inReadOnly }))
        .status,
    ).toBe(403);
  });

  it('creates the account’s own entities, relaying what the provider refuses', async () => {
    const created = await graceConsumer().create(FOLDER_TYPE.id, 'notes', { name: 'Hers' });
    expect(created.status).toBe(201);
    expect(((await created.json()) as EntityResult).entity).toMatchObject({
      ownerId: graceId,
      parent: null,
      access: { permissions: ALL, via: null },
    });

    const noParent = await graceConsumer().create(NOTE_TYPE.id, 'notes', { title: 'Loose' });
    expect(noParent.status).toBe(400);
    const invalid = await graceConsumer().create(FOLDER_TYPE.id, 'notes', { invalid: 'No name.' });
    expect(invalid.status).toBe(422);
    expect(await invalid.json()).toEqual({ error: { message: 'No name.' } });
    expect(
      (
        await graceConsumer().create(
          FOLDER_TYPE.id,
          'notes',
          {},
          { parent: { ownerId: adaId, id: 'x' } },
        )
      ).status,
    ).toBe(400);
  });

  it('moves an entity to another parent of its owner', async () => {
    const moved = await adaConsumer().update(at('notes', first), undefined, {
      parent: otherFolder.id,
    });
    expect(moved.status).toBe(200);
    expect(((await moved.json()) as EntityResult).entity.parent).toEqual(pointer(otherFolder));
    expect(first.parentId).toBe(otherFolder.id);

    // Grace writes in one folder, and reaches no other.
    await shareWithGrace(ownFolder, ['write']);
    const away = await graceConsumer().update(at('notes', second), undefined, {
      parent: otherFolder.id,
      via: pointer(ownFolder),
    });
    expect(away.status).toBe(404);
    expect(second.parentId).toBe(ownFolder.id);
  });

  it('moves a shared entity only within one share of an ancestor', async () => {
    // Grace edits a note and another folder, but holds no share of a folder holding both:
    // naming one she doesn't hold changes nothing, and the provider is never asked.
    await shareWithGrace(second, ['write']);
    await shareWithGrace(otherFolder, ['write']);
    const calls = notes.store.calls.length;

    for (const via of [undefined, pointer(ownFolder)]) {
      const moved = await graceConsumer().update(at('notes', second), undefined, {
        parent: otherFolder.id,
        ...(via && { via }),
      });
      expect(moved.status).toBe(403);
    }
    expect(notes.store.calls).toHaveLength(calls);
    expect(second.parentId).toBe(ownFolder.id);
  });

  it('deletes an entity, and the shares on it', async () => {
    await shareWithGrace(first, ['read']);

    expect((await adaConsumer().delete(at('notes', first))).status).toBe(204);
    expect(notes.store.entities).not.toContainEqual(first);
    const sharing = await adaConsumer().shares(at('notes', first));
    expect(await sharing.json()).toMatchObject({ shares: [] });
    expect((await graceConsumer().read(at('notes', first))).status).toBe(404);
  });

  it('drops the shares of an entity its provider no longer has', async () => {
    await shareWithGrace(first, ['read']);
    // Gone at the provider, behind the core's back.
    notes.store.entities.splice(notes.store.entities.indexOf(first), 1);

    expect((await graceConsumer().read(at('notes', first))).status).toBe(404);
    const sharing = await adaConsumer().shares(at('notes', first));
    expect(await sharing.json()).toMatchObject({ shares: [] });
  });

  it('keeps the shares of an entity its provider answers 404 about something else', async () => {
    await shareWithGrace(first, ['read']);

    // The folder it would move to is missing, not the note: the provider says 404, not 410.
    const moved = await adaConsumer().update(at('notes', first), undefined, { parent: 'missing' });

    expect(moved.status).toBe(404);
    const sharing = await adaConsumer().shares(at('notes', first));
    expect(await sharing.json()).toMatchObject({ shares: [{ account: { id: graceId } }] });
  });

  it("passes the type's own operations through, serving anything but JSON inert", async () => {
    const attachment = await adaConsumer().operation(at('notes', first), 'attachment');
    expect(attachment.status).toBe(200);
    expect(await attachment.text()).toBe('<script>alert(1)</script>');
    expect(attachment.headers.get('content-type')).toBe('text/html');
    expect(attachment.headers.get('content-disposition')).toBe('attachment; filename="note.html"');
    expect(attachment.headers.get('cache-control')).toBe('private, max-age=60');
    expect(attachment.headers.get('x-content-type-options')).toBe('nosniff');
    expect(attachment.headers.get('content-security-policy')).toContain('sandbox');
    expect(attachment.headers.get('x-provider-secret')).toBeNull();

    await shareWithGrace(ownFolder, ['read']);
    const summary = await graceConsumer().operation(at('notes', first), 'summary', 'POST', {
      via: pointer(ownFolder),
      query: { words: '3' },
      body: {},
    });
    expect(summary.status).toBe(200);
    expect(summary.headers.get('content-security-policy')).toBeNull();
    // `via` is the core's: the provider gets the rest.
    expect(await summary.json()).toEqual({
      entityId: first.id,
      method: 'POST',
      words: '3',
      via: null,
    });
    expect(notes.store.calls.findLast((call) => call.operation === 'summary')).toMatchObject({
      operation: 'summary',
      ownerId: adaId,
      actorId: graceId,
      within: pointer(ownFolder),
    });

    // Declared by the type, but not implemented by this provider; a standard operation.
    expect((await adaConsumer().operation(at('notes', first), 'archive', 'POST')).status).toBe(404);
    expect((await adaConsumer().operation(at('notes', first), 'read')).status).toBe(404);
  });
});

const asAda = () => consumerOf(core, notes.app, adaId);

describe('what a provider only reads', () => {
  const listed = async () => (await (await asAda().list(NOTE_TYPE.id)).json()) as EntityList;

  it('says so of the provider, of a place and of an entity, leaving only `read`', async () => {
    const home = folder(notes.store, adaId, 'Home');
    const open = note(notes.store, home, 'Open');
    note(notes.store, home, 'Locked').writable = false;
    note(notes.store, home, 'Elsewhere').place = 'old';
    notes.store.source.places.push({
      id: 'old',
      name: 'Old server',
      icon: '/old.png',
      writable: false,
      available: true,
    });

    const list = await listed();

    expect(list.providers[0]).toMatchObject({
      writable: true,
      places: [{ id: 'old', iconUrl: notes.app.endpoint('/old.png'), writable: false }],
    });
    expect(
      list.entities.map(({ data, place, access }) => [data, place, access.permissions]),
    ).toEqual([
      [{ title: 'Open' }, null, ALL],
      [{ title: 'Locked' }, null, ['read']],
      [{ title: 'Elsewhere' }, 'old', ['read']],
    ]);

    notes.store.source.writable = false;
    const readOnly = await listed();

    expect(readOnly.providers[0]).toMatchObject({ writable: false });
    expect(readOnly.entities.map(({ access }) => access.permissions)).toEqual([
      ['read'],
      ['read'],
      ['read'],
    ]);
    open.writable = false;
    const read = await asAda().read(at('notes', open));
    expect(((await read.json()) as EntityResult).entity.access.permissions).toEqual(['read']);
  });

  it('tells the provider the place something is created in', async () => {
    await asAda().send(
      'POST',
      fillPath(CORE_API_PATHS.providerEntities, { type: FOLDER_TYPE.id, providerId: 'notes' }),
      { body: { name: 'There' }, query: { place: 'old' } },
    );

    expect(notes.store.calls.at(-1)).toMatchObject({ operation: 'create', place: 'old' });
  });
});

describe('a part of a large answer', () => {
  const stream = (range: string) => {
    const home = folder(notes.store, adaId, 'Home');
    return asAda().operation(at('notes', note(notes.store, home, 'Sound')), 'stream', 'GET', {
      headers: { range },
    });
  };

  it('asks the provider for it and passes its 206 with its headers', async () => {
    const response = await stream('bytes=4-');

    expect(response.status).toBe(206);
    expect(await response.text()).toBe('efghij');
    expect(response.headers.get('content-range')).toBe('bytes 4-9/10');
    expect(response.headers.get('accept-ranges')).toBe('bytes');
    expect(response.headers.get('etag')).toBe('"sound"');
  });

  it('passes on a range past the end as the provider refuses it', async () => {
    const response = await stream('bytes=50-');

    expect(response.status).toBe(416);
    expect(response.headers.get('content-range')).toBe('bytes */10');
  });
});

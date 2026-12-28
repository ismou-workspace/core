import {
  CORE_API_PATHS,
  type EntityList,
  type EntitySharing,
  fillPath,
  type GivenShareList,
} from '@ismou-workspace/contracts';
import { ACTIVITY_LOG_API_PATHS, type ActivityEventPage } from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { deleteOwnAccount } from '../../support/core-settings';
import {
  type Consumer,
  consumerOf,
  type EntityAddress,
  type ProviderApp,
  startProviderApp,
} from '../../support/entity-consumer';
import type { StoredEntity } from '../../support/memory-providers';
import { register, signInToApp, startTestCore, type TestCore } from '../../support/test-core';
import { FOLDER_TYPE, NOTE_TYPE, NOTE_TYPES } from '../../support/test-types';

let core: TestCore;
let ada: TestBrowser;
let grace: TestBrowser;
let linus: TestBrowser;
let adaId: string;
let graceId: string;
let linusId: string;
let notes: ProviderApp;
let shared: StoredEntity;
let inside: StoredEntity;
let folderAddress: EntityAddress;
let noteAddress: EntityAddress;
let asAda: Consumer;
let asGrace: Consumer;
let asLinus: Consumer;

async function start(types = NOTE_TYPES) {
  core = await startTestCore();
  ada = createTestBrowser();
  grace = createTestBrowser();
  linus = createTestBrowser();
  adaId = (await register(core, ada, 'ada@example.com')).account.id;
  graceId = (await register(core, grace, 'grace@example.com', 'Grace Hopper')).account.id;
  linusId = (await register(core, linus, 'linus@example.com', 'Linus')).account.id;
  notes = await startProviderApp(core, ada, 'notes', 'Notes', { types });
  for (const browser of [ada, grace, linus]) await signInToApp(browser, notes.app);
  asAda = consumerOf(core, notes.app, adaId);
  asGrace = consumerOf(core, notes.app, graceId);
  asLinus = consumerOf(core, notes.app, linusId);

  shared = notes.store.seed({
    type: FOLDER_TYPE.id,
    ownerId: adaId,
    parentId: null,
    data: { name: 'Plans' },
  });
  inside = notes.store.seed({
    type: NOTE_TYPE.id,
    ownerId: adaId,
    parentId: shared.id,
    data: { title: 'Q1' },
  });
  folderAddress = { type: FOLDER_TYPE.id, providerId: 'notes', ownerId: adaId, id: shared.id };
  noteAddress = { type: NOTE_TYPE.id, providerId: 'notes', ownerId: adaId, id: inside.id };
}

beforeEach(() => start());

afterEach(async () => {
  await notes.app.close();
  await core.close();
});

const via = () => ({ type: FOLDER_TYPE.id, id: shared.id });

async function sharingOf(response: Response): Promise<EntitySharing> {
  expect(response.status).toBe(200);
  return (await response.json()) as EntitySharing;
}

const sharesOf = (sharing: EntitySharing) =>
  sharing.shares.map(({ account, permissions }) => ({ accountId: account.id, permissions }));

describe('granting', () => {
  it('shares permissions the sharer holds, completed with what they build on', async () => {
    const sharing = await sharingOf(
      await asAda.share(folderAddress, graceId, { permissions: ['write'] }),
    );

    expect(sharing).toMatchObject({
      owner: { id: adaId, name: 'Ada Lovelace' },
      shares: [
        {
          account: { id: graceId, name: 'Grace Hopper' },
          permissions: ['read', 'write'],
          grantedBy: { id: adaId },
        },
      ],
      permissions: ['read', 'write', 'share'],
    });
    // The core first made sure the entity exists, reading it as its owner.
    expect(notes.store.calls.at(-1)).toMatchObject({
      operation: 'read',
      ownerId: adaId,
      actorId: adaId,
    });

    const events = (await (
      await ada.request(core.api(`${ACTIVITY_LOG_API_PATHS.events}?action=entity:shared`))
    ).json()) as ActivityEventPage;
    expect(events.events[0]).toMatchObject({
      accountId: adaId,
      appId: 'notes',
      details: {
        type: FOLDER_TYPE.id,
        providerId: 'notes',
        entityId: shared.id,
        accountId: graceId,
        permissions: ['read', 'write'],
      },
    });
  });

  it('refuses the owner, the sharer itself, unknown permissions, accounts and entities', async () => {
    expect((await asAda.share(folderAddress, adaId, { permissions: ['read'] })).status).toBe(400);
    expect((await asAda.share(folderAddress, graceId, { permissions: ['fly'] })).status).toBe(400);
    const nobody = '0b5f1a8e-3c4d-4e6f-8a9b-1c2d3e4f5a6b';
    expect((await asAda.share(folderAddress, nobody, { permissions: ['read'] })).status).toBe(404);
    const missing = { ...folderAddress, id: 'missing' };
    expect((await asAda.share(missing, graceId, { permissions: ['read'] })).status).toBe(404);

    await asAda.share(folderAddress, graceId, { permissions: ['share'] });
    expect((await asGrace.share(folderAddress, graceId, { permissions: ['read'] })).status).toBe(
      403,
    );
  });

  it('lets an account reshare no more than it holds, and change no share holding more', async () => {
    await asAda.share(folderAddress, graceId, { permissions: ['share'] });

    const reshared = await sharingOf(
      await asGrace.share(folderAddress, linusId, { permissions: ['read'] }),
    );
    expect(sharesOf(reshared)).toEqual([
      { accountId: graceId, permissions: ['read', 'share'] },
      { accountId: linusId, permissions: ['read'] },
    ]);
    expect(reshared.shares[1]?.grantedBy?.id).toBe(graceId);
    expect(reshared.permissions).toEqual(['read', 'share']);

    expect((await asGrace.share(folderAddress, linusId, { permissions: ['write'] })).status).toBe(
      403,
    );
    await asAda.share(folderAddress, linusId, { permissions: ['write'] });
    expect((await asGrace.share(folderAddress, linusId, { permissions: ['read'] })).status).toBe(
      403,
    );
    expect((await asGrace.unshare(folderAddress, linusId)).status).toBe(403);

    // Without `share`, no sharing at all.
    expect((await asLinus.share(folderAddress, graceId, { permissions: ['read'] })).status).toBe(
      403,
    );
  });

  it('shares an entity through a share of its ancestor, by permission name', async () => {
    await asAda.share(folderAddress, graceId, { permissions: ['write', 'share'] });

    const sharing = await sharingOf(
      await asGrace.share(noteAddress, linusId, { permissions: ['write'] }, via()),
    );
    expect(sharing.permissions).toEqual(['read', 'write', 'share']);
    expect(sharesOf(sharing)).toEqual([{ accountId: linusId, permissions: ['read', 'write'] }]);
    // The provider checked the note lies within the folder shared with Grace.
    expect(notes.store.calls).toContainEqual(
      expect.objectContaining({
        operation: 'read',
        ownerId: adaId,
        actorId: graceId,
        within: via(),
      }),
    );

    const updated = await asLinus.update(noteAddress, { title: 'Q2' });
    expect(updated.status).toBe(200);
  });

  it("counts an ancestor's share only for what lies within it", async () => {
    const elsewhere = notes.store.seed({
      type: NOTE_TYPE.id,
      ownerId: adaId,
      parentId: null,
      data: { title: 'Outside' },
    });
    const elsewhereAddress = { ...noteAddress, id: elsewhere.id };
    await asAda.share(folderAddress, graceId, { permissions: ['write', 'share'] });
    await asAda.share(elsewhereAddress, graceId, { permissions: ['read', 'share'] });

    // Grace's folder share doesn't reach a note outside the folder: no `write` to give.
    expect(
      (await asGrace.share(elsewhereAddress, linusId, { permissions: ['write'] }, via())).status,
    ).toBe(404);
    expect(sharesOf(await sharingOf(await asAda.shares(elsewhereAddress)))).toEqual([
      { accountId: graceId, permissions: ['read', 'share'] },
    ]);
    // What her own share of the note holds needs no folder: a stale `via` changes nothing.
    expect((await asGrace.shares(elsewhereAddress, via())).status).toBe(200);
    expect(
      (await asGrace.share(elsewhereAddress, linusId, { permissions: ['read'] }, via())).status,
    ).toBe(200);
  });
});

describe('reading and removing', () => {
  it('shows who reaches an entity to whoever reaches it', async () => {
    await asAda.share(folderAddress, graceId, { permissions: ['read'] });

    expect(sharesOf(await sharingOf(await asGrace.shares(folderAddress)))).toEqual([
      { accountId: graceId, permissions: ['read'] },
    ]);
    // Shares of an ancestor are listed on the ancestor.
    const ofNote = await sharingOf(await asGrace.shares(noteAddress, via()));
    expect(ofNote).toMatchObject({ owner: { id: adaId }, shares: [], permissions: ['read'] });
    expect((await asLinus.shares(folderAddress)).status).toBe(404);
  });

  it('lets anyone leave, and the owner remove any share', async () => {
    await asAda.share(folderAddress, graceId, { permissions: ['read'] });
    await asAda.share(folderAddress, linusId, { permissions: ['read'] });

    expect((await asGrace.unshare(folderAddress, graceId)).status).toBe(204);
    expect((await asGrace.read(folderAddress)).status).toBe(404);
    expect((await asAda.unshare(folderAddress, linusId)).status).toBe(204);
    expect((await asAda.unshare(folderAddress, linusId)).status).toBe(404);
    expect(sharesOf(await sharingOf(await asAda.shares(folderAddress)))).toEqual([]);

    const events = (await (
      await ada.request(core.api(`${ACTIVITY_LOG_API_PATHS.events}?action=entity:unshared`))
    ).json()) as ActivityEventPage;
    expect(events.events.map(({ accountId, details }) => [accountId, details.accountId])).toEqual([
      [adaId, linusId],
      [graceId, graceId],
    ]);
  });

  it("removes no share through an ancestor's share the entity lies outside of", async () => {
    const elsewhere = notes.store.seed({
      type: NOTE_TYPE.id,
      ownerId: adaId,
      parentId: null,
      data: { title: 'Outside' },
    });
    const elsewhereAddress = { ...noteAddress, id: elsewhere.id };
    await asAda.share(folderAddress, graceId, { permissions: ['write', 'share'] });
    await asAda.share(elsewhereAddress, linusId, { permissions: ['read'] });
    await asAda.share(noteAddress, linusId, { permissions: ['read'] });

    expect((await asGrace.unshare(elsewhereAddress, linusId, via())).status).toBe(404);
    expect(sharesOf(await sharingOf(await asAda.shares(elsewhereAddress)))).toEqual([
      { accountId: linusId, permissions: ['read'] },
    ]);
    // Within the folder, the folder's share removes it.
    expect((await asGrace.unshare(noteAddress, linusId, via())).status).toBe(204);
  });

  it('drops the shares of a deleted account, and those on its entities', async () => {
    const graceFolder = notes.store.seed({
      type: FOLDER_TYPE.id,
      ownerId: graceId,
      parentId: null,
      data: { name: 'Hers' },
    });
    await asAda.share(folderAddress, graceId, { permissions: ['share'] });
    await asGrace.share(folderAddress, linusId, { permissions: ['read'] });
    const hers = { ...folderAddress, ownerId: graceId, id: graceFolder.id };
    await asGrace.share(hers, linusId, { permissions: ['read'] });

    const deleted = await deleteOwnAccount(core, grace);
    expect(deleted.status).toBe(200);

    // The share Grace granted belongs to the folder: it stays, its granter forgotten.
    const sharing = await sharingOf(await asAda.shares(folderAddress));
    expect(sharesOf(sharing)).toEqual([{ accountId: linusId, permissions: ['read'] }]);
    expect(sharing.shares[0]?.grantedBy).toBeNull();
    const list = (await (await asLinus.list(FOLDER_TYPE.id)).json()) as EntityList;
    expect(list.entities.map(({ id }) => id)).toEqual([shared.id]);
  });
});

describe('inherited shares', () => {
  const at = ({ type, ownerId, id }: StoredEntity): EntityAddress => ({
    type,
    providerId: 'notes',
    ownerId,
    id,
  });

  it('shows who reaches it through what it lies in, without a share of their own', async () => {
    await asAda.share(folderAddress, graceId, { permissions: ['write'] });
    await asAda.share(folderAddress, linusId, { permissions: ['read'] });
    await asAda.share(noteAddress, linusId, { permissions: ['read'] });

    const sharing = await sharingOf(await asAda.shares(noteAddress));

    expect(sharing.inherited).toEqual([
      {
        account: expect.objectContaining({ id: graceId }),
        permissions: ['read', 'write'],
        from: {
          type: FOLDER_TYPE.id,
          id: shared.id,
          entity: expect.objectContaining({
            data: { name: 'Plans' },
            access: { permissions: ['read', 'write', 'share'], via: null },
          }),
        },
      },
    ]);
  });

  it('names an ancestor only to who can open it', async () => {
    await asAda.share(folderAddress, graceId, { permissions: ['read'] });
    await asAda.share(noteAddress, linusId, { permissions: ['read'] });

    const linuss = await sharingOf(await asLinus.shares(noteAddress));
    const graces = await sharingOf(await asGrace.shares(noteAddress, via()));

    expect(linuss.inherited).toEqual([
      expect.objectContaining({ from: { type: FOLDER_TYPE.id, id: shared.id, entity: null } }),
    ]);
    expect(graces.inherited[0]?.from.entity).toMatchObject({
      data: { name: 'Plans' },
      access: { permissions: ['read'], via: via() },
    });
  });

  it('leaves them out, and the rest whole, when the provider fails', async () => {
    await asAda.share(folderAddress, graceId, { permissions: ['read'] });
    await asAda.share(noteAddress, linusId, { permissions: ['read'] });
    notes.store.failWith(500);

    const sharing = await sharingOf(await asAda.shares(noteAddress));

    expect(sharing.inherited).toEqual([]);
    expect(sharesOf(sharing)).toEqual([{ accountId: linusId, permissions: ['read'] }]);
  });

  it('gathers every level above, nearest first, uniting what an account holds on several', async () => {
    // Folders that nest.
    await notes.app.close();
    await core.close();
    await start([{ ...FOLDER_TYPE, parent: FOLDER_TYPE.id }, NOTE_TYPE]);
    const seed = (type: string, parentId: string, data: Record<string, unknown>) =>
      notes.store.seed({ type, ownerId: adaId, parentId, data });
    const year = seed(FOLDER_TYPE.id, shared.id, { name: '2027' });
    const month = seed(FOLDER_TYPE.id, year.id, { name: 'May' });
    const note = seed(NOTE_TYPE.id, month.id, { title: 'Trip' });
    await asAda.share(folderAddress, graceId, { permissions: ['write'] });
    await asAda.share(at(month), graceId, { permissions: ['read'] });
    await asAda.share(at(year), linusId, { permissions: ['read'] });

    const sharing = await sharingOf(await asAda.shares(at(note)));

    expect(
      sharing.inherited.map(({ account, permissions, from }) => [account.id, permissions, from.id]),
    ).toEqual([
      [graceId, ['read', 'write'], month.id],
      [linusId, ['read'], year.id],
    ]);
  });
});

describe('given shares', () => {
  const given = (consumer: Consumer, type: string) =>
    consumer.send('GET', fillPath(CORE_API_PATHS.givenShares, { type }));

  it('lists the own entities an account shared, with whom, latest first', async () => {
    const other = notes.store.seed({
      type: FOLDER_TYPE.id,
      ownerId: adaId,
      parentId: null,
      data: { name: 'Trips' },
    });
    await asAda.share(folderAddress, graceId, { permissions: ['read'] });
    await asAda.share({ ...folderAddress, id: other.id }, linusId, { permissions: ['read'] });
    await asAda.share(noteAddress, linusId, { permissions: ['read'] });

    const response = await given(asAda, FOLDER_TYPE.id);

    expect(response.status).toBe(200);
    const { shares } = (await response.json()) as GivenShareList;
    expect(shares.map(({ entity, accounts }) => [entity.id, accounts.map(({ id }) => id)])).toEqual(
      [
        [other.id, [linusId]],
        [shared.id, [graceId]],
      ],
    );
    expect(await (await given(asGrace, FOLDER_TYPE.id)).json()).toEqual({ shares: [] });
  });

  it('needs the read permission of the type', async () => {
    const response = await given(asAda, 'notes.unknown');

    expect(response.status).toBe(404);
  });
});

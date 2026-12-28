import type { TestBrowser } from '@ismou-workspace/test-kit';
import { createTestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EntityCaller } from '../../../src/modules/entities/entity-access.service';
import type { EntityToolCall } from '../../../src/modules/entities/entity-tool.service';
import { consumerOf, type ProviderApp, startProviderApp } from '../../support/entity-consumer';
import type { StoredEntity } from '../../support/memory-providers';
import { register, signInToApp, startTestCore, type TestCore } from '../../support/test-core';
import { FOLDER_TYPE, NOTE_PERMISSIONS, NOTE_TYPE } from '../../support/test-types';

let core: TestCore;
let ada: TestBrowser;
let grace: TestBrowser;
let adaId: string;
let graceId: string;
let notes: ProviderApp;
let folder: StoredEntity;
let note: StoredEntity;

beforeEach(async () => {
  core = await startTestCore();
  ada = createTestBrowser();
  grace = createTestBrowser();
  adaId = (await register(core, ada, 'ada@example.com')).account.id;
  graceId = (await register(core, grace, 'grace@example.com', 'Grace Hopper')).account.id;
  notes = await startProviderApp(core, ada, 'notes', 'Notes');
  await signInToApp(ada, notes.app);
  await signInToApp(grace, notes.app);
  folder = notes.store.seed({
    type: FOLDER_TYPE.id,
    ownerId: adaId,
    parentId: null,
    data: { name: 'Plans' },
  });
  note = notes.store.seed({
    type: NOTE_TYPE.id,
    ownerId: adaId,
    parentId: folder.id,
    data: { title: 'Q1' },
  });
});

afterEach(async () => {
  await notes.app.close();
  await core.close();
});

const callerFor = (accountId: string): EntityCaller => ({
  accountId,
  appId: 'notes',
  scope: NOTE_PERMISSIONS,
});

const via = () => ({ type: FOLDER_TYPE.id, id: folder.id });

function run(
  accountId: string,
  call: Partial<EntityToolCall> & { tool: string },
  scope?: string[],
) {
  return core.entityTools.runTool(
    { ...callerFor(accountId), ...(scope && { scope }) },
    {
      type: NOTE_TYPE.id,
      providerId: 'notes',
      input: { title: 'Q2' },
      files: [],
      confirmed: false,
      ...call,
    },
    AbortSignal.timeout(5_000),
  );
}

const onNote = () => ({ ownerId: adaId, id: note.id, via: null });

describe('running a tool', () => {
  it('acts on an entity, and answers it as the broker shows it, with what undoes it', async () => {
    const outcome = await run(adaId, { tool: 'rename', entity: onNote() });

    expect(outcome).toMatchObject({
      kind: 'done',
      result: {
        entity: {
          type: NOTE_TYPE.id,
          providerId: 'notes',
          ownerId: adaId,
          data: { title: 'Q2' },
          access: { permissions: ['read', 'write', 'share'], via: null },
        },
        undo: { tool: 'rename', entity: note.id, input: { title: 'Q1' } },
      },
    });
  });

  it('acts in a parent shared with the account, as its owner, within the share', async () => {
    const owner = consumerOf(core, notes.app, adaId);
    await owner.share(
      { type: FOLDER_TYPE.id, providerId: 'notes', ownerId: adaId, id: folder.id },
      graceId,
      { permissions: ['write'] },
    );

    const outcome = await run(graceId, {
      tool: 'add',
      parent: { ownerId: adaId, id: folder.id, via: via() },
      files: [new File(['hello'], 'a.txt')],
      confirmed: true,
    });

    expect(outcome).toMatchObject({
      kind: 'done',
      result: {
        entity: { ownerId: adaId, access: { permissions: ['read', 'write'], via: via() } },
        message: 'a.txt: hello',
      },
    });
    expect(notes.store.calls.at(-1)).toMatchObject({
      operation: 'add',
      ownerId: adaId,
      actorId: graceId,
      within: via(),
    });
  });

  it('acts at the top of the account’s own when nothing is named', async () => {
    expect(await run(graceId, { tool: 'jot' })).toEqual({ kind: 'done', result: {} });
    expect(await run(adaId, { tool: 'add' })).toMatchObject({
      kind: 'done',
      result: { entity: { ownerId: adaId, parent: null } },
    });
  });

  it('answers what the person has to agree to, then runs once they did', async () => {
    const call = { tool: 'rename', entity: onNote(), input: { title: 'gone' } };

    expect(await run(adaId, call)).toEqual({ kind: 'needs', effect: 'destroy' });
    expect(await run(adaId, { ...call, confirmed: true })).toMatchObject({ kind: 'done' });
  });

  it('refuses a missing permission, without calling the provider', async () => {
    const before = notes.store.calls.length;

    expect(await run(adaId, { tool: 'jot' }, ['notes.note:read'])).toMatchObject({
      kind: 'refused',
      status: 403,
    });
    expect(await run(graceId, { tool: 'rename', entity: onNote() })).toMatchObject({
      kind: 'refused',
      status: 404,
    });
    expect(notes.store.calls).toHaveLength(before);
  });

  it('refuses an unknown tool, and does not know whether a failed call ran', async () => {
    expect(await run(adaId, { tool: 'burn' })).toMatchObject({ kind: 'refused', status: 404 });

    notes.store.failWith(500);

    expect(await run(adaId, { tool: 'jot' })).toEqual({ kind: 'unknown' });
  });

  it('has no HTTP route', async () => {
    const owner = consumerOf(core, notes.app, adaId);

    const response = await owner.send('POST', `/api/entities/${NOTE_TYPE.id}/tools/jot`, {
      body: { input: {} },
    });

    expect(response.status).toBe(404);
  });
});

import {
  type ChangeReport,
  CORE_CHANGE_PATHS,
  type EntityNotice,
} from '@ismou-workspace/contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { createParser, type EventSourceMessage } from 'eventsource-parser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteOwnAccount } from '../../support/core-settings';
import {
  type Consumer,
  consumerOf,
  type EntityAddress,
  type ProviderApp,
  startProviderApp,
} from '../../support/entity-consumer';
import type { StoredEntity } from '../../support/memory-providers';
import { appTokenOf } from '../../support/test-app';
import { register, signInToApp, startTestCore, type TestCore } from '../../support/test-core';
import { FOLDER_TYPE, NOTE_TYPE } from '../../support/test-types';

/** How long a test waits for an event it expects. */
const EVENT_WAIT_MS = 3000;

/** A page's stream of changes, read event by event. */
interface OpenedStream {
  status: number;
  /** The next event, past the position the core gives first. */
  next(): Promise<EventSourceMessage>;
  /** The id of the last event or position read. */
  lastId(): string | undefined;
  close(): void;
}

let core: TestCore;
let ada: TestBrowser;
let grace: TestBrowser;
let linus: TestBrowser;
let adaId: string;
let graceId: string;
let linusId: string;
let notes: ProviderApp;
let folder: StoredEntity;
let folderAddress: EntityAddress;
let asAda: Consumer;
let asGrace: Consumer;
let asLinus: Consumer;
const opened: OpenedStream[] = [];

async function openStream(token: string, lastEventId?: string): Promise<OpenedStream> {
  const abort = new AbortController();
  const response = await fetch(core.api(CORE_CHANGE_PATHS.stream), {
    headers: {
      authorization: `Bearer ${token}`,
      ...(lastEventId && { 'last-event-id': lastEventId }),
    },
    signal: abort.signal,
  });
  const queue: EventSourceMessage[] = [];
  let lastId: string | undefined;
  const parser = createParser({
    onEvent: (event) => queue.push(event),
    onId: (id) => {
      lastId = id;
    },
  });
  const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
  const stream: OpenedStream = {
    status: response.status,
    async next() {
      const until = Date.now() + EVENT_WAIT_MS;
      while (!queue.length) {
        if (!reader || Date.now() > until) throw new Error('No event came.');
        const read = await Promise.race([
          reader.read(),
          new Promise<undefined>((settle) =>
            setTimeout(() => settle(undefined), until - Date.now()),
          ),
        ]);
        if (!read || read.done) continue;
        parser.feed(read.value);
      }
      return queue.shift() as EventSourceMessage;
    },
    lastId: () => lastId,
    close: () => abort.abort(),
  };
  opened.push(stream);
  return stream;
}

const entityOf = (event: EventSourceMessage) => {
  expect(event.event).toBe('entity');
  return JSON.parse(event.data) as EntityNotice;
};

async function report(token: string, changes: ChangeReport['changes']) {
  return fetch(core.api(CORE_CHANGE_PATHS.reports), {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ changes }),
  });
}

beforeEach(async () => {
  core = await startTestCore();
  ada = createTestBrowser();
  grace = createTestBrowser();
  linus = createTestBrowser();
  adaId = (await register(core, ada, 'ada@example.com')).account.id;
  graceId = (await register(core, grace, 'grace@example.com', 'Grace Hopper')).account.id;
  linusId = (await register(core, linus, 'linus@example.com', 'Linus')).account.id;
  notes = await startProviderApp(core, ada, 'notes', 'Notes');
  for (const browser of [ada, grace, linus]) await signInToApp(browser, notes.app);
  asAda = consumerOf(core, notes.app, adaId);
  asGrace = consumerOf(core, notes.app, graceId);
  asLinus = consumerOf(core, notes.app, linusId);
  folder = notes.store.seed({
    type: FOLDER_TYPE.id,
    ownerId: adaId,
    parentId: null,
    data: { name: 'Plans' },
  });
  folderAddress = { type: FOLDER_TYPE.id, providerId: 'notes', ownerId: adaId, id: folder.id };
});

afterEach(async () => {
  vi.useRealTimers();
  for (const stream of opened.splice(0)) stream.close();
  await notes.app.close();
  await core.close();
});

describe('live updates', () => {
  it('tell the owner and whoever shares what it lies in, never anyone else', async () => {
    expect((await asAda.share(folderAddress, graceId, { permissions: ['read'] })).status).toBe(200);
    const adaStream = await openStream(asAda.token);
    const graceStream = await openStream(asGrace.token);
    const linusStream = await openStream(asLinus.token);

    const created = await asAda.create(
      NOTE_TYPE.id,
      'notes',
      { title: 'Q1' },
      { parent: { ownerId: adaId, id: folder.id } },
    );
    expect(created.status).toBe(201);
    const { id } = ((await created.json()) as { entity: { id: string } }).entity;
    // Linus's own note: the first thing he hears of.
    await asLinus.create(FOLDER_TYPE.id, 'notes', { name: 'Mine' });

    const notice = { type: NOTE_TYPE.id, providerId: 'notes', ownerId: adaId, id };
    expect(entityOf(await adaStream.next())).toEqual({ ...notice, change: 'created' });
    expect(entityOf(await graceStream.next())).toEqual({ ...notice, change: 'created' });
    expect(entityOf(await linusStream.next())).toMatchObject({
      type: FOLDER_TYPE.id,
      ownerId: linusId,
    });
  });

  it('tell a share given to whom it is given and to the owner', async () => {
    const adaStream = await openStream(asAda.token);
    const graceStream = await openStream(asGrace.token);

    await asAda.share(folderAddress, graceId, { permissions: ['read'] });

    const notice = { ...folderAddress, change: 'access' };
    expect(entityOf(await graceStream.next())).toEqual(notice);
    expect(entityOf(await adaStream.next())).toEqual(notice);
  });

  it('tell whom an entity was shared with that it is gone, with the entity or its owner', async () => {
    const note = notes.store.seed({
      type: NOTE_TYPE.id,
      ownerId: adaId,
      parentId: null,
      data: { title: 'Q1' },
    });
    const noteAddress = { ...folderAddress, type: NOTE_TYPE.id, id: note.id };
    const linusFolder = notes.store.seed({
      type: FOLDER_TYPE.id,
      ownerId: linusId,
      parentId: null,
      data: { name: 'Mine' },
    });
    const linusAddress = { ...folderAddress, ownerId: linusId, id: linusFolder.id };
    await asAda.share(noteAddress, graceId, { permissions: ['read'] });
    await asLinus.share(linusAddress, graceId, { permissions: ['read'] });
    const graceStream = await openStream(asGrace.token);

    expect((await asAda.delete(noteAddress)).status).toBe(204);
    expect(entityOf(await graceStream.next())).toEqual({ ...noteAddress, change: 'access' });

    const deleted = await deleteOwnAccount(core, linus);
    expect(deleted.status).toBe(200);
    expect(entityOf(await graceStream.next())).toEqual({ ...linusAddress, change: 'access' });
  });

  it('tell some entities unnamed to whoever shares one of the owner’s of that type', async () => {
    const note = notes.store.seed({
      type: NOTE_TYPE.id,
      ownerId: adaId,
      parentId: folder.id,
      data: { title: 'Q1' },
    });
    await asAda.share({ ...folderAddress, type: NOTE_TYPE.id, id: note.id }, graceId, {
      permissions: ['read'],
    });
    const graceStream = await openStream(asGrace.token);
    const linusStream = await openStream(asLinus.token);

    const reported = await report(await appTokenOf(notes.app), [
      {
        kind: 'entity',
        type: NOTE_TYPE.id,
        ownerId: adaId,
        id: null,
        change: 'deleted',
        ancestors: [{ type: FOLDER_TYPE.id, id: folder.id }],
      },
    ]);

    expect(reported.status).toBe(202);
    expect(entityOf(await graceStream.next())).toEqual({
      type: NOTE_TYPE.id,
      providerId: 'notes',
      ownerId: adaId,
      id: null,
      change: 'deleted',
    });
    await expect(linusStream.next()).rejects.toThrow('No event came.');
  });

  it('resume after the last event heard, or reset when it cannot', async () => {
    const first = await openStream(asAda.token);
    await asAda.create(FOLDER_TYPE.id, 'notes', { name: 'One' });
    await first.next();
    const heard = first.lastId();
    first.close();
    await asAda.create(FOLDER_TYPE.id, 'notes', { name: 'Two' });

    const resumed = await openStream(asAda.token, heard);
    const elsewhere = await openStream(asAda.token, 'another-run.3');

    expect(entityOf(await resumed.next())).toMatchObject({ change: 'created' });
    expect((await elsewhere.next()).event).toBe('reset');
  });

  it('take topics to the app’s own pages of that account, and nothing it does not provide', async () => {
    const adaStream = await openStream(asAda.token);
    const appToken = await appTokenOf(notes.app);

    const others = await report(appToken, [
      {
        kind: 'entity',
        type: 'mail.email',
        ownerId: adaId,
        id: 'x',
        change: 'created',
        ancestors: [],
      },
      {
        kind: 'entity',
        type: NOTE_TYPE.id,
        ownerId: adaId,
        id: 'x',
        change: 'created',
        ancestors: [{ type: NOTE_TYPE.id, id: 'y' }],
      },
      { kind: 'topic', accountId: graceId, topic: 'labels' },
    ]);
    const accepted = await report(appToken, [
      { kind: 'topic', accountId: adaId, topic: 'labels' },
      { kind: 'topic', accountId: null, topic: 'settings' },
    ]);

    expect(others.status).toBe(202);
    expect(accepted.status).toBe(202);
    for (const topic of ['labels', 'settings']) {
      const event = await adaStream.next();
      expect(event.event).toBe('topic');
      expect(JSON.parse(event.data)).toEqual({ topic });
    }
  });

  it('take reports from apps only, at their rate', async () => {
    const appToken = await appTokenOf(notes.app);
    const change = { kind: 'topic' as const, accountId: adaId, topic: 'labels' };
    // The clock stands still: the allowance refills only when the test says, however slow it runs.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });

    const asAccount = await report(asAda.token, [change]);
    const answers: Response[] = [];
    for (let batch = 0; batch < 5; batch += 1) {
      answers.push(
        await report(
          appToken,
          Array.from({ length: 500 }, () => change),
        ),
      );
    }

    expect(asAccount.status).toBe(401);
    expect(answers.map((answer) => answer.status)).toEqual([202, 202, 202, 202, 429]);
    // 500 more, at 200 a second: 2.5 seconds, rounded up.
    expect(answers.at(-1)?.headers.get('retry-after')).toBe('3');
    vi.setSystemTime(Date.now() + 3000);
    expect((await report(appToken, [change])).status).toBe(202);
  });

  it('stream to an account’s token only', async () => {
    const appToken = await appTokenOf(notes.app);

    expect((await openStream(appToken)).status).toBe(401);
    expect((await openStream('nonsense')).status).toBe(401);
  });
});

import { CHANGE_EVENTS, CORE_API_PATHS, CORE_CHANGE_PATHS } from '@ismou-workspace/contracts';
import {
  NOTIFICATION_LIST_PATHS,
  NOTIFICATION_WEB_PATHS,
  type NotificationList,
  type PushKey,
} from '@ismou-workspace/core-contracts';
import { createSecretBox } from '@ismou-workspace/server-kit';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accounts } from '../../../src/modules/accounts/account.entity';
import { createPushGateway } from '../../../src/modules/notifications/push.gateway';
import { pushSubscriptions } from '../../../src/modules/notifications/push-subscription.entity';
import { enrollNativeClient } from '../../support/core-settings';
import { consumerOf, type ProviderApp, startProviderApp } from '../../support/entity-consumer';
import type { StoredEntity } from '../../support/memory-providers';
import { MANIFEST, signInNativeClient } from '../../support/native-client';
import { createPushService } from '../../support/push-service';
import { appTokenOf } from '../../support/test-app';
import { register, signInToApp, startTestCore, type TestCore } from '../../support/test-core';
import { FOLDER_TYPE, NOTE_TYPE } from '../../support/test-types';

let core: TestCore;
let ada: TestBrowser;
let grace: TestBrowser;
let adaId: string;
let graceId: string;
let notes: ProviderApp;
let token: string;
let pushService: ReturnType<typeof createPushService>;

beforeEach(async () => {
  pushService = createPushService();
  core = await startTestCore({ pushFetch: pushService.fetch });
  ada = createTestBrowser();
  grace = createTestBrowser();
  adaId = (await register(core, ada, 'ada@example.com')).account.id;
  graceId = (await register(core, grace, 'grace@example.com', 'Grace Hopper')).account.id;
  notes = await startProviderApp(core, ada, 'notes', 'Notes');
  await signInToApp(ada, notes.app);
  await signInToApp(grace, notes.app);
  token = await appTokenOf(notes.app);
});

afterEach(async () => {
  await notes.app.close();
  await core.close();
});

function post(input: Record<string, unknown> = {}, as = token) {
  return fetch(core.api(CORE_API_PATHS.notifications), {
    method: 'POST',
    headers: { authorization: `Bearer ${as}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      accountId: adaId,
      level: 'important',
      messages: { en: { title: 'Hello', body: 'A note' }, fr: { title: 'Salut', body: 'Note' } },
      ...input,
    }),
  });
}

async function listed(browser: TestBrowser = ada) {
  const response = await browser.request(core.api(NOTIFICATION_LIST_PATHS.list));
  expect(response.status).toBe(200);
  return ((await response.json()) as NotificationList).notifications;
}

const sendJson = (browser: TestBrowser, method: string, path: string, body: unknown) =>
  browser.request(core.api(path), {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

async function subscribe(browser: TestBrowser, name: string) {
  const device = pushService.browser(name);
  const response = await sendJson(
    browser,
    'PUT',
    NOTIFICATION_WEB_PATHS.subscription,
    device.subscription,
  );
  expect(response.status).toBe(204);
  return device;
}

const setLevel = (notificationLevel: 'important' | 'all' | 'none') =>
  core.database.update(accounts).set({ notificationLevel }).where(eq(accounts.id, adaId)).run();

describe('posting', () => {
  it('keeps what an app tells an account, in its language, and shows it on open pages', async () => {
    const stream = await ada.request(core.api(CORE_CHANGE_PATHS.stream));
    const reader = stream.body?.getReader();

    expect((await post({ path: '/n/1' })).status).toBe(202);

    expect(await listed()).toEqual([
      expect.objectContaining({
        app: { id: 'notes', name: 'Notes' },
        level: 'important',
        title: 'Hello',
        url: notes.app.endpoint('/n/1'),
        tag: null,
        readAt: null,
      }),
    ]);
    let heard = '';
    while (!heard.includes(`event: ${CHANGE_EVENTS.notification}`)) {
      heard += new TextDecoder().decode((await reader?.read())?.value);
    }
    expect(heard).toContain('"appName":"Notes"');
    await reader?.cancel();
    expect(await listed(grace)).toEqual([]);
  });

  it('shows it on the stream of the Android apps, which “Right away” keeps open', async () => {
    const enrolled = await enrollNativeClient(core, ada, MANIFEST);
    expect(enrolled.status).toBe(200);
    const { tokens } = await signInNativeClient(core, ada, MANIFEST.id, {
      scope: 'openid offline_access directory:read',
    });
    const stream = await fetch(core.api(CORE_CHANGE_PATHS.stream), {
      headers: { authorization: `Bearer ${tokens.access_token}` },
    });
    const reader = stream.body?.getReader();

    expect((await post()).status).toBe(202);

    let heard = '';
    while (!heard.includes(`event: ${CHANGE_EVENTS.notification}`)) {
      heard += new TextDecoder().decode((await reader?.read())?.value);
    }
    await reader?.cancel();
  });

  it('replaces the earlier one of the same tag, and the app may take it back', async () => {
    await post({ tag: 'a', messages: { en: { title: 'One', body: '' } } });
    await post({ tag: 'a', messages: { en: { title: 'Two', body: '' } } });
    await post({ tag: 'b' });

    expect((await listed()).map(({ title }) => title).sort()).toEqual(['Hello', 'Two']);

    const removed = await fetch(
      core.api(`${CORE_API_PATHS.notifications}?account=${adaId}&tag=a`),
      { method: 'DELETE', headers: { authorization: `Bearer ${token}` } },
    );

    expect(removed.status).toBe(204);
    expect((await listed()).map(({ tag }) => tag)).toEqual(['b']);
  });

  it('marks what was read, for its account only', async () => {
    await post();
    const [first] = await listed();

    await sendJson(grace, 'POST', NOTIFICATION_LIST_PATHS.read, { ids: [first?.id] });
    expect((await listed())[0]?.readAt).toBeNull();
    const read = await sendJson(ada, 'POST', NOTIFICATION_LIST_PATHS.read, { ids: [first?.id] });

    expect(read.status).toBe(204);
    expect((await listed())[0]?.readAt).not.toBeNull();
  });

  it('is for the app as itself, about an account that allowed it', async () => {
    const linus = (await register(core, createTestBrowser(), 'linus@example.com', 'Linus')).account;

    expect((await post({ accountId: linus.id })).status).toBe(404);
    const accountToken = notes.app.accessTokenOf(adaId);
    expect((await post({}, accountToken)).status).toBe(401);
    // An app's token never reads what every app said.
    const read = await fetch(core.api(NOTIFICATION_LIST_PATHS.list), {
      headers: { authorization: `Bearer ${accountToken}` },
    });
    expect(read.status).toBe(403);
  });

  it('lets an app post 60 a minute to one account', async () => {
    // Held still: a slow machine would otherwise give the bucket its next place back.
    vi.useFakeTimers({ toFake: ['Date'] });
    for (let index = 0; index < 60; index += 1) {
      expect((await post({ tag: 'same' })).status).toBe(202);
    }

    expect((await post({ tag: 'same' })).status).toBe(429);
    expect((await post({ accountId: graceId })).status).toBe(202);
    vi.useRealTimers();
  });
});

describe('about an entity', () => {
  let folder: StoredEntity;
  let note: StoredEntity;

  beforeEach(() => {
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

  const address = (entity: StoredEntity) => ({
    type: entity.type,
    providerId: 'notes',
    ownerId: adaId,
    id: entity.id,
  });
  const about = (accountId: string) => post({ accountId, entity: address(note) });

  it('reaches its owner', async () => {
    expect((await about(adaId)).status).toBe(202);
  });

  it.each([
    ['the entity itself', () => note],
    ['what it lies in', () => folder],
  ])('reaches who it is shared with on %s, until the share is taken back', async (_, shared) => {
    const owner = consumerOf(core, notes.app, adaId);
    expect((await about(graceId)).status).toBe(404);
    expect(await listed(grace)).toEqual([]);
    await owner.share(address(shared()), graceId, { permissions: ['read'] });
    await subscribe(grace, 'grace');

    expect((await about(graceId)).status).toBe(202);
    await vi.waitFor(() => expect(pushService.received).toHaveLength(1));

    await owner.unshare(address(shared()), graceId);
    expect((await about(graceId)).status).toBe(404);

    expect(await listed(grace)).toHaveLength(1);
    expect(pushService.received).toHaveLength(1);
  });

  it('is refused for an entity of another app', async () => {
    const response = await post({ entity: { ...address(note), providerId: 'other' } });

    expect(response.status).toBe(404);
    expect(await listed()).toEqual([]);
  });
});

describe('push', () => {
  it('reaches a subscribed browser, signed with the core’s key', async () => {
    const key = (await (await ada.request(core.api(NOTIFICATION_WEB_PATHS.key))).json()) as PushKey;
    await subscribe(ada, 'laptop');

    await post({ tag: 'a', path: '/n/1' });

    await vi.waitFor(() => expect(pushService.received).toHaveLength(1));
    const [message] = pushService.received;
    expect(message?.payload).toEqual({
      title: 'Hello',
      body: 'A note',
      url: notes.app.endpoint('/n/1'),
      tag: 'a',
      iconUrl: expect.stringContaining('/'),
    });
    expect(message?.headers.Authorization).toContain(`k=${key.key}`);
    expect(message?.headers.Urgency).toBe('high');
  });

  it.each([
    ['none', []],
    ['important', ['Important']],
    ['all', ['Important', 'Normal']],
  ] as const)('sends and lists what the level `%s` lets through', async (level, titles) => {
    await subscribe(ada, 'laptop');
    setLevel(level);

    for (const [importance, title] of [
      ['important', 'Important'],
      ['normal', 'Normal'],
    ]) {
      await post({ level: importance, messages: { en: { title, body: '' } } });
    }

    expect((await listed()).map(({ title }) => title).sort()).toEqual(titles);
    await vi.waitFor(() => expect(pushService.received).toHaveLength(titles.length));
    expect(pushService.received.map(({ payload }) => payload.title).sort()).toEqual(titles);
  });

  it('forgets a subscription the push service no longer knows', async () => {
    const dead = await subscribe(ada, 'old-phone');
    pushService.answers.set(dead.subscription.endpoint, 410);
    const count = () => core.database.select().from(pushSubscriptions).all().length;
    expect(count()).toBe(1);

    await post();

    await vi.waitFor(() => expect(count()).toBe(0));
  });

  it('sends nothing to a browser signed out, or unsubscribed', async () => {
    await subscribe(ada, 'laptop');
    await ada.request(core.api(NOTIFICATION_WEB_PATHS.subscription), { method: 'DELETE' });

    await post();

    expect(pushService.received).toEqual([]);
  });

  it.each([
    'https://127.0.0.1/push',
    'https://localhost/push',
    'https://[::1]/push',
    'https://192.168.0.1/push',
  ])('never reaches %s', async (endpoint) => {
    const stored = new Map<string, string>();
    const gateway = createPushGateway({
      settings: {
        webPushKeys: () => stored.get('keys'),
        setWebPushKeys: (sealed) => stored.set('keys', sealed),
      },
      secrets: createSecretBox(Buffer.alloc(32)),
      coreUrl: 'https://core.example.com',
    });
    const { subscription } = pushService.browser('x');

    await expect(
      gateway.send(
        { ...subscription.keys, endpoint } as never,
        { title: '', body: '', url: '', tag: null, iconUrl: '' },
        'normal',
      ),
    ).rejects.toThrow();
  });
});

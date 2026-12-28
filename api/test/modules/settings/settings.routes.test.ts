import { CORE_SETTINGS_PATHS, fillPath, type SettingsAppList } from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS, type EnrollmentReview } from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { deleteOwnAccount } from '../../support/core-settings';
import { startProviderApp } from '../../support/entity-consumer';
import { startSettingsApp } from '../../support/settings-app';
import {
  register,
  signInToApp,
  startTestCore,
  TEST_PASSWORD,
  type TestCore,
} from '../../support/test-core';

/* Who may ask for which settings, and what passes between the browser and an app. */

let core: TestCore;
let admin: TestBrowser;
let member: TestBrowser;
let notes: Awaited<ReturnType<typeof startSettingsApp>>;

beforeEach(async () => {
  core = await startTestCore();
  admin = createTestBrowser();
  await register(core, admin, 'ada@example.com');
  member = createTestBrowser();
  await register(core, member, 'grace@example.com', 'Grace Hopper');
  notes = await startSettingsApp(core, admin);
});

afterEach(async () => {
  await notes.app.close();
  await core.close();
});

type Scope = 'account' | 'administration';

const pageUrl = (scope: Scope, appId = 'notes') =>
  core.api(fillPath(CORE_SETTINGS_PATHS.page, { appId, scope, page: 'main' }));

const actionUrl = (action: string, query = '') =>
  `${core.api(fillPath(CORE_SETTINGS_PATHS.action, { appId: 'notes', scope: 'account', action }))}${query}`;

const run = (action: string, body: object = {}, browser = admin, query = '') =>
  browser.sendJson(actionUrl(action, query), { input: {}, ...body });

const index = async (browser: TestBrowser) =>
  (await (await browser.request(core.api(CORE_SETTINGS_PATHS.index))).json()) as SettingsAppList;

const messageOf = async (response: Response) =>
  ((await response.json()) as { error: { message: string; fields?: object } }).error;

interface Field {
  id: string;
  value: unknown;
  options?: { value: string; label: string }[];
}

async function fieldsOf(response: Response) {
  const page = (await response.json()) as { blocks: { fields?: Field[] }[] };
  return page.blocks[0]?.fields ?? [];
}

describe('who may ask', () => {
  it('lists an app never opened as not allowed, without asking it', async () => {
    const { apps } = await index(member);

    expect(apps).toContainEqual(
      expect.objectContaining({
        id: 'notes',
        place: 'apps',
        scopes: { account: { state: 'not-allowed' } },
      }),
    );
    expect((await member.request(pageUrl('account'))).status).toBe(403);
  });

  it('gives an account its own settings once it opened the app', async () => {
    await signInToApp(member, notes.app);

    const { apps } = await index(member);

    expect(apps[0]?.scopes).toEqual({
      account: { state: 'ready', overview: expect.objectContaining({ summary: 'Yours (en)' }) },
    });
    const page = await member.request(pageUrl('account'));
    expect(page.status).toBe(200);
    expect(page.headers.get('cache-control')).toBe('no-store');
  });

  it('keeps the administration for those who administer apps', async () => {
    expect((await member.request(pageUrl('administration'))).status).toBe(403);
    expect((await admin.request(pageUrl('administration'))).status).toBe(200);
    expect((await index(admin)).apps[0]?.scopes.administration?.state).toBe('ready');
  });

  it('knows no settings of an app without them, a stranger, or another scope', async () => {
    const plain = await startProviderApp(core, admin, 'jotter', 'Jotter');

    expect((await admin.request(pageUrl('account', 'jotter'))).status).toBe(404);
    expect((await admin.request(pageUrl('account', 'nothing'))).status).toBe(404);
    expect((await admin.request(pageUrl('everyone' as Scope))).status).toBe(404);
    await plain.app.close();
  });

  it('asks signed-in browsers only, and no other site’s request', async () => {
    expect((await createTestBrowser().request(pageUrl('account'))).status).toBe(401);
    // Nor an app, with a token it holds for the account.
    await signInToApp(admin, notes.app);
    const [token] = notes.app.accessTokens();
    const asApp = await fetch(pageUrl('account'), {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(asApp.status).toBe(401);
    const foreign = await fetch(actionUrl('refuse'), {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ input: {} }),
    });
    expect(foreign.status).toBe(403);
  });
});

describe('enrolling an app with settings', () => {
  it('warns that it asks for them inside Ismou', async () => {
    const review = await admin.sendJson(core.api(CORE_WEB_API_PATHS.enrollmentReviews), {
      manifest: await notes.app.manifest(),
    });

    expect(((await review.json()) as EnrollmentReview).warnings).toContain('asks_settings');
  });
});

describe('a page of an app', () => {
  beforeEach(async () => {
    await signInToApp(admin, notes.app);
  });

  it('has its pictures on the app’s origin', async () => {
    const page = (await (await admin.request(pageUrl('account'))).json()) as {
      blocks: { items?: { media: { image: string } }[] }[];
    };

    expect(page.blocks[1]?.items?.[0]?.media.image).toBe(notes.app.endpoint('/first.svg'));
  });

  it('drops a choice of provider with nothing to choose', async () => {
    const fields = await fieldsOf(await admin.request(pageUrl('account')));

    expect(fields.map(({ id }) => id)).toEqual(['pictures']);
  });

  it('lists the providers the account allowed, the app’s own first, and takes no other', async () => {
    const jotter = await startProviderApp(core, admin, 'jotter', 'Jotter');
    await signInToApp(admin, jotter.app);

    const fields = await fieldsOf(await admin.request(pageUrl('account')));

    expect(fields[1]).toMatchObject({
      value: 'notes',
      options: [
        { value: 'notes', label: 'On your server' },
        { value: 'jotter', label: 'Jotter' },
      ],
    });
    const patch = (storage: string) =>
      admin.sendJson(pageUrl('account'), { values: { storage } }, 'PATCH');
    const refused = await patch('stranger');
    expect(refused.status).toBe(422);
    expect((await messageOf(refused)).fields).toEqual({ storage: expect.any(String) });
    expect((await patch('jotter')).status).toBe(200);
    expect(notes.state.storage).toBe('jotter');
    await jotter.app.close();
  });

  it('saves a change and reads the next items of a list', async () => {
    const saved = await admin.sendJson(
      pageUrl('account'),
      { values: { pictures: false } },
      'PATCH',
    );
    expect(saved.status).toBe(200);
    expect(notes.state.pictures).toBe(false);

    const list = await admin.request(
      `${core.api(fillPath(CORE_SETTINGS_PATHS.list, { appId: 'notes', scope: 'account', page: 'main', list: 'sources' }))}?cursor=second`,
    );
    expect(await list.json()).toMatchObject({ items: [{ id: 'second' }] });
  });
});

describe('an action', () => {
  beforeEach(async () => {
    await signInToApp(admin, notes.app);
  });

  it('that asks for the password needs it right, and never passes it on', async () => {
    expect((await run('wipe')).status).toBe(403);
    expect((await run('wipe', { password: 'wrong' })).status).toBe(403);
    expect(notes.state.calls).toEqual([]);

    const done = await run('wipe', { password: TEST_PASSWORD });

    expect(await done.json()).toEqual({ message: 'Done' });
    expect(notes.state.calls).toEqual([expect.objectContaining({ action: 'wipe', input: {} })]);
    expect(JSON.stringify(notes.state.calls)).not.toContain(TEST_PASSWORD);
  });

  it('that needs the password can’t be talked out of it by the caller', async () => {
    const attacks: [object, string][] = [
      [{}, '?page=nothing'],
      [{}, '?page=other&of=something'],
      [{ in: { list: 'elsewhere', item: 'first' } }, ''],
      [{ pick: 'other' }, ''],
    ];

    for (const [body, query] of attacks) {
      expect((await run('wipe', body, admin, query)).status).toBe(403);
    }
    // Nor by a field the core doesn't know.
    expect((await run('wipe', { confirmed: 'wipe' })).status).toBe(400);
    expect(notes.state.calls).toEqual([]);
  });

  it('on an item asks for it too, even further down its list', async () => {
    const on = (item: string) => ({ in: { list: 'sources', item } });
    expect((await run('remove', on('first'))).status).toBe(403);
    expect((await run('forget', on('second'))).status).toBe(403);
    expect(notes.state.calls).toEqual([]);
  });

  it('sends its files on, and takes one of its own back as a download', async () => {
    const form = new FormData();
    form.set('call', JSON.stringify({ input: {} }));
    form.set('file:archive', new File(['zip'], 'notes.zip'));
    const sent = await admin.request(actionUrl('import'), { method: 'POST', body: form });
    expect(sent.status).toBe(200);
    expect(notes.state.calls).toEqual([expect.objectContaining({ files: ['archive'] })]);

    const download = await run('export');
    expect(download.headers.get('content-disposition')).toBe('attachment; filename="notes.html"');
    expect(download.headers.get('content-security-policy')).toContain('sandbox');
    expect(download.headers.get('cache-control')).toBe('no-store');
    expect(await download.text()).toBe('the notes');
  });

  it('passes the app’s refusals on, and where it leads on the app', async () => {
    const taken = await run('refuse');
    expect(taken.status).toBe(422);
    expect(await messageOf(taken)).toEqual({
      message: 'Already taken.',
      fields: { name: 'Already taken.' },
    });
    const conflict = await run('refuse', { input: { conflict: true } });
    expect(conflict.status).toBe(409);
    expect((await messageOf(conflict)).message).toBe('Not now.');
    expect(await (await run('leave')).json()).toEqual({
      open: notes.app.endpoint('/connect?to=elsewhere'),
    });
  });

  it('is limited as any password check', async () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      expect((await run('wipe', { password: 'wrong' })).status).toBe(403);
    }

    const refused = await run('wipe', { password: TEST_PASSWORD });

    expect(refused.status).toBe(429);
    expect(refused.headers.get('retry-after')).not.toBeNull();
    // The same count as the account's other confirmations.
    const deletion = await deleteOwnAccount(core, admin);
    expect(deletion.status).toBe(429);
  });
});

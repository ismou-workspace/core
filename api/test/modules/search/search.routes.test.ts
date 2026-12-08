import { fillPath, PLATFORM_VERSION } from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installations } from '../../../src/modules/marketplace/installation.entity';
import { CORE_SEARCH_PATH } from '../../../src/modules/search/search.routes';
import type { SearchResults } from '../../../src/modules/search/search.service';
import { SAMPLE_MANIFEST, startTestApp, type TestApp } from '../../support/test-app';
import { enrollApp, register, startTestCore, type TestCore } from '../../support/test-core';

let core: TestCore;
let apps: TestApp[];
let admin: TestBrowser;

beforeEach(async () => {
  core = await startTestCore();
  apps = [];
  admin = createTestBrowser();
  await register(core, admin, 'ada@example.com', 'Ada Lovelace');
});

afterEach(async () => {
  for (const app of apps) await app.close();
  await core.close();
});

/** Enrolls a sample app called `name`, its id the name in lower case. */
async function enroll(name: string) {
  const app = await startTestApp(core.url, {
    manifest: { ...SAMPLE_MANIFEST, id: name.toLowerCase(), name },
  });
  apps.push(app);
  return enrollApp(core, admin, app);
}

function searchUrl(query: Record<string, string> = {}) {
  const params = new URLSearchParams(query).toString();
  return core.api(params ? `${CORE_SEARCH_PATH}?${params}` : CORE_SEARCH_PATH);
}

async function search(query: Record<string, string> = {}, browser = admin) {
  const response = await browser.request(searchUrl(query));
  expect(response.status).toBe(200);
  return (await response.json()) as SearchResults;
}

/** Each group as its kind, its total and its items' names. */
function summary({ groups }: SearchResults) {
  return groups.map((group) => ({
    kind: group.kind,
    total: group.total,
    names:
      group.kind === 'app'
        ? group.items.map((app) => app.name)
        : group.items.map(({ account }) => account.name),
  }));
}

async function grant(accountId: string, permissions: string[]) {
  const response = await admin.sendJson(
    core.api(fillPath(CORE_WEB_API_PATHS.accountPermissions, { accountId })),
    { permissions },
    'PUT',
  );
  expect(response.status).toBe(200);
}

describe('the search across Admin', () => {
  it('is refused to accounts reading neither the apps nor the accounts', async () => {
    expect((await createTestBrowser().request(searchUrl({ q: 'ada' }))).status).toBe(401);
    const member = createTestBrowser();
    await register(core, member, 'grace@example.com', 'Grace Hopper');

    expect((await member.request(searchUrl({ q: 'ada' }))).status).toBe(403);
  });

  it('only searches the kinds the account may list', async () => {
    await enroll('Notes');
    const member = createTestBrowser();
    const { account } = await register(core, member, 'grace@example.com', 'Grace Hopper');
    await grant(account.id, ['admin:apps:read']);

    expect(summary(await search({ q: 'e' }, member))).toEqual([
      { kind: 'app', total: 1, names: ['Notes'] },
    ]);
    expect((await member.request(searchUrl({ q: 'e', kind: 'account' }))).status).toBe(403);
  });

  it('finds apps by name, id or address, and accounts by name or email, without accents', async () => {
    await enroll('Notes');
    await enroll('Agenda');
    await register(core, createTestBrowser(), 'elodie@example.org', 'Élodie Martin');
    await register(core, createTestBrowser(), 'grace@example.com', 'Grace Hopper');

    expect(summary(await search({ q: 'ELODIE' }))).toEqual([
      { kind: 'app', total: 0, names: [] },
      { kind: 'account', total: 1, names: ['Élodie Martin'] },
    ]);
    expect(summary(await search({ q: 'example.org' }))).toEqual([
      { kind: 'app', total: 0, names: [] },
      { kind: 'account', total: 1, names: ['Élodie Martin'] },
    ]);
    // Every word must be found: "grace martin" is nobody.
    expect(summary(await search({ q: 'grace martin' }))[1]?.total).toBe(0);
    expect(summary(await search({ q: 'agenda' }))[0]).toEqual({
      kind: 'app',
      total: 1,
      names: ['Agenda'],
    });
    // Both sample apps live on the loopback address: both match it, in the administrators' order.
    expect(summary(await search({ q: '127.0.0.1' }))[0]).toEqual({
      kind: 'app',
      total: 2,
      names: ['Notes', 'Agenda'],
    });
  });

  it('lists those matched by their name first', async () => {
    await register(core, createTestBrowser(), 'turing@example.com', 'Alan Turing');
    await register(core, createTestBrowser(), 'turing.fan@example.com', 'Aaron Adams');

    // Alan Turing (his name) before Aaron Adams (his email only), though Aaron comes first by name.
    expect(summary(await search({ q: 'turing' }))[1]).toEqual({
      kind: 'account',
      total: 2,
      names: ['Alan Turing', 'Aaron Adams'],
    });
  });

  it('shows a few results of each kind, and more once narrowed to one, with their totals', async () => {
    for (const name of ['Bob', 'Carol', 'Dave', 'Erin', 'Frank']) {
      await register(core, createTestBrowser(), `${name.toLowerCase()}@example.com`, name);
    }

    const all = summary(await search({ q: 'example' }));
    expect(all.map(({ kind }) => kind)).toEqual(['app', 'account']);
    expect(all[1]?.total).toBe(6);
    expect(all[1]?.names).toHaveLength(5);

    expect(summary(await search({ q: 'example', kind: 'account' }))).toEqual([
      {
        kind: 'account',
        total: 6,
        names: ['Ada Lovelace', 'Bob', 'Carol', 'Dave', 'Erin', 'Frank'],
      },
    ]);
    expect(summary(await search({ q: 'example', kind: 'app' }))).toEqual([
      { kind: 'app', total: 0, names: [] },
    ]);
  });

  it('shows every app and the accounts created last when there is no query', async () => {
    await enroll('Notes');
    await enroll('Agenda');
    await register(core, createTestBrowser(), 'grace@example.com', 'Grace Hopper');
    await register(core, createTestBrowser(), 'alan@example.com', 'Alan Turing');

    expect(summary(await search())).toEqual([
      { kind: 'app', total: 2, names: ['Notes', 'Agenda'] },
      { kind: 'account', total: 3, names: ['Alan Turing', 'Grace Hopper', 'Ada Lovelace'] },
    ]);
  });

  it('tells each app’s state and the version the core runs', async () => {
    const notes = await enroll('Notes');
    await enroll('Agenda');
    core.database
      .insert(installations)
      .values({
        appId: notes.id,
        repositoryId: null,
        package: {
          id: notes.id,
          name: 'Notes',
          version: '1.4.0',
          format: 3,
          platform: PLATFORM_VERSION,
          runtime: 1,
          bundle: { url: 'notes.tar.gz', sha256: 'a'.repeat(64) },
        },
        installedBy: null,
        installedAt: new Date(),
      })
      .run();

    const [group] = (await search({ kind: 'app' })).groups;
    expect(group?.kind === 'app' && group.items).toEqual([
      {
        id: 'notes',
        name: 'Notes',
        url: apps[0]?.url,
        listed: true,
        updatePending: false,
        version: '1.4.0',
      },
      {
        id: 'agenda',
        name: 'Agenda',
        url: apps[1]?.url,
        listed: true,
        updatePending: false,
        version: null,
      },
    ]);
  });

  it('refuses an unknown kind', async () => {
    expect((await admin.request(searchUrl({ kind: 'note' }))).status).toBe(400);
  });
});

import {
  type Account,
  APP_PROTOCOL_PATHS,
  CORE_API_PATHS,
  DIRECTORY_SEARCH_LIMIT,
  type DirectoryAccountList,
} from '@ismou-workspace/contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createEntityShareRepository } from '../../../src/modules/entities/entity-share.repository';
import { SAMPLE_MANIFEST, startTestApp, type TestApp } from '../../support/test-app';
import {
  enrollApp,
  register,
  signInToApp as signInThrough,
  startTestCore,
  type TestCore,
} from '../../support/test-core';

let core: TestCore;
let admin: TestBrowser;
let grace: Account;
let apps: TestApp[];

beforeEach(async () => {
  core = await startTestCore();
  apps = [];
  admin = createTestBrowser();
  await register(core, admin, 'ada@example.com', 'Ada Lovelace');
  ({ account: grace } = await register(core, createTestBrowser(), 'g.hopper@example.com', 'Grace'));
});

afterEach(async () => {
  for (const app of apps) await app.close();
  await core.close();
});

const directoryUrl = (query: string) => `${core.api(CORE_API_PATHS.directory)}?${query}`;

async function readDirectory(browser: TestBrowser, query: string) {
  const response = await browser.request(directoryUrl(query));
  return { status: response.status, body: (await response.json()) as DirectoryAccountList };
}

/** Enrolls a sample app requesting `permissions`, signs `browser`'s account in, returns it. */
async function signInToApp(browser: TestBrowser, permissions = SAMPLE_MANIFEST.permissions) {
  const app = await startTestApp(core.url, {
    manifest: { ...SAMPLE_MANIFEST, id: `notes-${apps.length + 1}`, permissions },
  });
  apps.push(app);
  await enrollApp(core, admin, app);
  await signInThrough(browser, app);
  return app;
}

describe('directory', () => {
  it('finds accounts by name or email, case-insensitively, identity only', async () => {
    const byName = await readDirectory(admin, 'search=GRAC');
    expect(byName.status).toBe(200);
    expect(byName.body).toEqual({ accounts: [grace] });

    const byEmail = await readDirectory(admin, 'search=hopper%40');
    expect(byEmail.body.accounts.map((account) => account.id)).toEqual([grace.id]);

    // `%` is a plain character, not a wildcard.
    expect((await readDirectory(admin, 'search=%25')).body).toEqual({ accounts: [] });
  });

  it('returns a few accounts at most', async () => {
    for (let index = 0; index <= DIRECTORY_SEARCH_LIMIT; index += 1) {
      await register(core, createTestBrowser(), `member-${index}@example.com`, `Member ${index}`);
    }

    const { body } = await readDirectory(admin, 'search=member');

    expect(body.accounts).toHaveLength(DIRECTORY_SEARCH_LIMIT);
  });

  it('looks accounts up by id, leaving unknown ones out', async () => {
    const unknown = '00000000-0000-4000-8000-000000000000';

    const { body } = await readDirectory(admin, `ids=${unknown},${grace.id},${grace.id}`);

    expect(body).toEqual({ accounts: [grace] });
  });

  it('answers 400 without a search or a lookup', async () => {
    expect((await readDirectory(admin, '')).status).toBe(400);
    expect((await readDirectory(admin, 'search=%20')).status).toBe(400);
    expect((await readDirectory(admin, 'ids=nope')).status).toBe(400);
  });

  it('requires a signed-in account (every account holds directory:read)', async () => {
    const anonymous = await createTestBrowser().request(directoryUrl('search=grace'));
    expect(anonymous.status).toBe(401);
  });

  it('answers apps only when their access token was granted directory:read', async () => {
    const withoutScope = await signInToApp(admin);
    const [accessToken] = withoutScope.accessTokens();
    const refused = await fetch(directoryUrl('search=grace'), {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    // The account holds `directory:read`, but never granted it to this app.
    expect(refused.status).toBe(403);

    const browser = createTestBrowser();
    await register(core, browser, 'linus@example.com', 'Linus');
    const withScope = await signInToApp(browser, [
      ...SAMPLE_MANIFEST.permissions,
      'directory:read',
    ]);
    // Its web client reaches the directory through the app's relay.
    const relayed = await browser.request(
      `${withScope.endpoint(APP_PROTOCOL_PATHS.coreRelay)}${CORE_API_PATHS.directory.slice('/api'.length)}?search=grace`,
    );
    expect(relayed.status).toBe(200);
    expect(await relayed.json()).toEqual({ accounts: [grace] });
  });

  it("keeps the launcher open to every app, with the account's own entries", async () => {
    const app = await signInToApp(admin);
    const [accessToken] = app.accessTokens();

    const response = await fetch(core.api(CORE_API_PATHS.launcher), {
      headers: { authorization: `Bearer ${accessToken}` },
    });

    expect(response.status).toBe(200);
    const { entries } = (await response.json()) as { entries: { kind: string }[] };
    expect(entries.map((entry) => entry.kind)).toEqual(['app', 'app', 'settings']);
  });
});

describe('suggestions', () => {
  const suggestions = async (browser: TestBrowser) => {
    const response = await browser.request(core.api(CORE_API_PATHS.directorySuggestions));
    expect(response.status).toBe(200);
    return ((await response.json()) as DirectoryAccountList).accounts;
  };

  it('suggests whom the account shared with first, then the latest of a small instance', async () => {
    const linus = createTestBrowser();
    await register(core, linus, 'linus@example.com', 'Linus');
    createEntityShareRepository(core.database).replace({
      entity: { type: 'notes.note', providerId: 'notes', ownerId: grace.id, id: '1' },
      accountId: (await adminId()).id,
      permissions: ['read'],
      grantedBy: grace.id,
      grantedAt: new Date(),
    });

    expect((await suggestions(admin)).map(({ name }) => name)).toEqual(['Grace', 'Linus']);
  });

  it('suggests no stranger on a larger instance', async () => {
    for (let index = 0; index < 19; index += 1) {
      await register(core, createTestBrowser(), `member-${index}@example.com`, `Member ${index}`);
    }

    expect(await suggestions(admin)).toEqual([]);
  });

  async function adminId() {
    const { accounts } = (await readDirectory(admin, 'search=ada%40')).body;
    return accounts[0] as Account;
  }
});

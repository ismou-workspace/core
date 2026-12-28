import { fillPath } from '@ismou-workspace/contracts';
import { type AppRepositoryList, MARKETPLACE_API_PATHS } from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, describe, expect, it } from 'vitest';
import { type CoreDatabase, openCoreDatabase } from '../../../src/database/core-database';
import { createAppRepositoryRepository } from '../../../src/modules/marketplace/app-repository.repository';
import {
  register,
  startTestCore,
  TEST_DATABASE_CONFIG,
  type TestCore,
} from '../../support/test-core';

const BUILT_IN = [
  'https://github.com/ismou-workspace/notes',
  'https://github.com/ismou-workspace/tasks',
];

let core: TestCore | undefined;
let closeDatabase = () => {};
afterEach(async () => {
  await core?.close();
  closeDatabase();
});

/** A core offering the built-in repositories, on a database of its own or an earlier core's. */
async function startCore(database?: CoreDatabase) {
  core = await startTestCore({
    database,
    builtIns: { repositories: BUILT_IN, nativeClients: [] },
    repositoryFetch: async () => new Response('Not found', { status: 404 }),
  });
  const admin = createTestBrowser();
  await register(core, admin, 'ada@example.com');
  return { core, admin };
}

async function listRepositories(started: TestCore, admin: TestBrowser) {
  const response = await admin.request(started.api(MARKETPLACE_API_PATHS.repositories));
  expect(response.status).toBe(200);
  return ((await response.json()) as AppRepositoryList).repositories;
}

const removeRepository = (started: TestCore, admin: TestBrowser, repositoryId: string) =>
  admin.request(started.api(fillPath(MARKETPLACE_API_PATHS.repository, { repositoryId })), {
    method: 'DELETE',
  });

describe('built-in repositories', () => {
  it('are listed by every core, and stay', async () => {
    const { core: started, admin } = await startCore();

    const repositories = await listRepositories(started, admin);
    expect(repositories.map(({ url, builtIn }) => ({ url, builtIn }))).toEqual(
      BUILT_IN.map((url) => ({ url, builtIn: true })),
    );
    const [first] = repositories;
    if (!first) throw new Error('No repository.');
    expect((await removeRepository(started, admin, first.id)).status).toBe(409);
    expect(await listRepositories(started, admin)).toHaveLength(BUILT_IN.length);
  });

  it('keep the ones an earlier core listed, by any address of the same files, first', async () => {
    const earlier = openCoreDatabase(TEST_DATABASE_CONFIG);
    closeDatabase = earlier.close;
    const records = createAppRepositoryRepository(earlier.database);
    const notes = records.create({
      url: 'https://github.com/ismou-workspace/notes.git',
      addedBy: null,
    });
    const other = records.create({ url: 'https://github.com/acme/wiki', addedBy: null });

    const { core: started, admin } = await startCore(earlier.database);

    const repositories = await listRepositories(started, admin);
    expect(repositories.map(({ id, url, builtIn }) => ({ id, url, builtIn }))).toEqual([
      // Ismou's own first, in their file's order; then the others.
      { id: notes.id, url: notes.url, builtIn: true },
      { id: expect.any(String), url: BUILT_IN[1], builtIn: true },
      { id: other.id, url: other.url, builtIn: false },
    ]);
    expect((await removeRepository(started, admin, notes.id)).status).toBe(409);
    expect((await removeRepository(started, admin, other.id)).status).toBe(204);
  });

  it('refuse to be added again by another address', async () => {
    const { core: started, admin } = await startCore();

    const response = await admin.sendJson(started.api(MARKETPLACE_API_PATHS.repositories), {
      url: 'https://github.com/ismou-workspace/notes/tree/HEAD',
    });

    expect(response.status).toBe(409);
  });
});

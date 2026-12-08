import { fillPath } from '@ismou-workspace/contracts';
import {
  CORE_WEB_API_PATHS,
  type EnrolledNativeClientList,
  type NativeClientManifest,
} from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, describe, expect, it } from 'vitest';
import { type CoreDatabase, openCoreDatabase } from '../../../src/database/core-database';
import {
  register,
  startTestCore,
  TEST_DATABASE_CONFIG,
  type TestCore,
} from '../../support/test-core';

const BUILT_IN: NativeClientManifest = {
  kind: 'native',
  id: 'ismou-mobile',
  name: 'Ismou mobile',
  permissions: ['directory:read'],
  redirectUris: ['net.ismou.test:/oauth'],
};

let core: TestCore | undefined;
let closeDatabase = () => {};
afterEach(async () => {
  await core?.close();
  closeDatabase();
});

async function startCore(manifest: NativeClientManifest, database?: CoreDatabase) {
  await core?.close();
  core = await startTestCore({
    database,
    builtIns: { repositories: [], nativeClients: [manifest] },
  });
  return core;
}

async function listClients(started: TestCore, admin: TestBrowser) {
  const response = await admin.request(started.api(CORE_WEB_API_PATHS.nativeClients));
  expect(response.status).toBe(200);
  return ((await response.json()) as EnrolledNativeClientList).clients;
}

describe('built-in native clients', () => {
  it('are enrolled by every core, and can be neither revoked nor enrolled by hand', async () => {
    const started = await startCore(BUILT_IN);
    const admin = createTestBrowser();
    await register(started, admin, 'ada@example.com');

    expect(await listClients(started, admin)).toMatchObject([
      { id: BUILT_IN.id, permissions: BUILT_IN.permissions, builtIn: true },
    ]);
    const revoked = await admin.request(
      started.api(fillPath(CORE_WEB_API_PATHS.nativeClient, { clientId: BUILT_IN.id })),
      { method: 'DELETE' },
    );
    expect(revoked.status).toBe(409);
    const enrolled = await admin.sendJson(started.api(CORE_WEB_API_PATHS.nativeClients), {
      manifest: { ...BUILT_IN, permissions: ['directory:read', 'account:read'] },
    });
    expect(enrolled.status).toBe(409);
  });

  it('are enrolled again when a newer core changes them, and only then', async () => {
    const earlier = openCoreDatabase(TEST_DATABASE_CONFIG);
    closeDatabase = earlier.close;
    let started = await startCore(BUILT_IN, earlier.database);
    const admin = createTestBrowser();
    await register(started, admin, 'ada@example.com');
    const [first] = await listClients(started, admin);

    started = await startCore(BUILT_IN, earlier.database);
    expect((await listClients(started, admin))[0]?.enrolledAt).toBe(first?.enrolledAt);

    const changed: NativeClientManifest = {
      ...BUILT_IN,
      permissions: ['directory:read', 'account:read'],
    };
    started = await startCore(changed, earlier.database);
    expect(await listClients(started, admin)).toMatchObject([
      { id: BUILT_IN.id, permissions: changed.permissions, builtIn: true },
    ]);
  });
});

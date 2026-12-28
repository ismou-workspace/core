import type { NativeClientManifest } from '@ismou-workspace/core-contracts';
import { createTestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, describe, expect, it } from 'vitest';
import { BUILT_INS } from '../../../src/built-ins';
import { type CoreDatabase, openCoreDatabase } from '../../../src/database/core-database';
import { createNativeClientRepository } from '../../../src/modules/native-clients/native-client.repository';
import { ANDROID_CLIENT_ID } from '../../../src/modules/native-clients/native-client.service';
import {
  enrollNativeClient,
  listOf,
  pageOf,
  removeNativeClient,
} from '../../support/core-settings';
import { REDIRECT_URI, refreshNative, signInNativeClient } from '../../support/native-client';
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

/** The clients as stored: their permissions, and when they were enrolled. */
const storedClients = (started: TestCore) =>
  createNativeClientRepository(started.database)
    .list()
    .map(({ client }) => client);

describe('built-in native clients', () => {
  it('are enrolled by every core, and can’t be enrolled by hand', async () => {
    const started = await startCore(BUILT_IN);
    const admin = createTestBrowser();
    await register(started, admin, 'ada@example.com');

    expect(storedClients(started)).toMatchObject([
      { id: BUILT_IN.id, permissions: BUILT_IN.permissions },
    ]);
    const page = await pageOf(started, admin, 'administration', 'apps');
    expect(listOf(page, 'clients')).toMatchObject([
      { id: BUILT_IN.id, description: 'Included with Ismou · 0 devices signed in' },
    ]);
    const enrolled = await enrollNativeClient(started, admin, {
      ...BUILT_IN,
      permissions: ['directory:read', 'account:read'],
    });
    expect(enrolled.status).toBe(409);
  });

  it('stay removed once an administrator removed them, a restart included', async () => {
    const earlier = openCoreDatabase(TEST_DATABASE_CONFIG);
    closeDatabase = earlier.close;
    let started = await startCore(BUILT_IN, earlier.database);
    const admin = createTestBrowser();
    await register(started, admin, 'ada@example.com');

    expect((await removeNativeClient(started, admin, BUILT_IN.id)).status).toBe(200);
    started = await startCore(BUILT_IN, earlier.database);

    expect(storedClients(started)[0]?.removedAt).not.toBeNull();
  });

  it('are enrolled again when a newer core changes them, and only then', async () => {
    const earlier = openCoreDatabase(TEST_DATABASE_CONFIG);
    closeDatabase = earlier.close;
    let started = await startCore(BUILT_IN, earlier.database);
    const admin = createTestBrowser();
    await register(started, admin, 'ada@example.com');
    const [first] = storedClients(started);

    started = await startCore(BUILT_IN, earlier.database);
    expect(storedClients(started)[0]?.enrolledAt).toBe(first?.enrolledAt);

    const changed: NativeClientManifest = {
      ...BUILT_IN,
      permissions: ['directory:read', 'account:read'],
    };
    started = await startCore(changed, earlier.database);
    expect(storedClients(started)).toMatchObject([
      { id: BUILT_IN.id, permissions: changed.permissions },
    ]);
  });
});

describe('Ismou for Android', () => {
  const android = BUILT_INS.nativeClients.find(({ id }) => id === ANDROID_CLIENT_ID);

  it('signs the account in for Pass and Contacts', () => {
    expect(android).toMatchObject({ name: 'Ismou for Android', apps: ['pass', 'contacts'] });
  });

  it('signs every phone in again when its manifest changes', async () => {
    const earlier = openCoreDatabase(TEST_DATABASE_CONFIG);
    closeDatabase = earlier.close;
    const before: NativeClientManifest = {
      ...BUILT_IN,
      apps: ['pass'],
      redirectUris: [REDIRECT_URI],
    };
    let started = await startCore(before, earlier.database);
    const ada = createTestBrowser();
    await register(started, ada, 'ada@example.com');
    const { tokens } = await signInNativeClient(started, ada, BUILT_IN.id, {
      scope: 'openid offline_access directory:read',
    });

    started = await startCore({ ...before, apps: ['pass', 'contacts'] }, earlier.database);
    const refused = await refreshNative(started, BUILT_IN.id, tokens.refresh_token);
    expect(await refused.json()).toMatchObject({ error: 'invalid_grant' });
  });
});

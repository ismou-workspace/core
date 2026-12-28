import type { NativeClientManifest } from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REMOVAL_UNDO_MS } from '../../../../src/modules/apps/removal';
import { appConsents } from '../../../../src/modules/consents/app-consent.entity';
import {
  act,
  enrollNativeClient,
  listOf,
  pageOf,
  removeApp,
  removeNativeClient,
} from '../../../support/core-settings';
import { SAMPLE_MANIFEST, startTestApp, type TestApp } from '../../../support/test-app';
import {
  enrollApp,
  register,
  signInToApp,
  startTestCore,
  type TestCore,
} from '../../../support/test-core';

const CLIENT: NativeClientManifest = {
  kind: 'native',
  id: 'notes-phone',
  name: 'Notes phone',
  permissions: ['directory:read'],
  redirectUris: ['net.ismou.test:/oauth'],
};

let core: TestCore;
let app: TestApp;
let admin: TestBrowser;

beforeEach(async () => {
  core = await startTestCore();
  admin = createTestBrowser();
  await register(core, admin, 'ada@example.com');
  app = await startTestApp(core.url, { manifest: SAMPLE_MANIFEST });
  await enrollApp(core, admin, app);
});

afterEach(async () => {
  vi.useRealTimers();
  await app.close();
  await core.close();
});

const apps = async () => listOf(await pageOf(core, admin, 'administration', 'apps'), 'apps');

const consents = () => core.database.select().from(appConsents).all();

const later = () => new Date(Date.now() + REMOVAL_UNDO_MS + 1_000);

describe('removing an app', () => {
  it('can be undone, people then signing in without consenting again', async () => {
    await signInToApp(admin, app);

    const done = await removeApp(core, admin, SAMPLE_MANIFEST.id);
    const { undo } = (await done.json()) as { undo: { action: string; call: object } };
    expect(await apps()).toEqual([]);

    expect((await act(core, admin, 'administration', undo.action, undo.call)).status).toBe(200);
    expect(await apps()).toMatchObject([{ id: SAMPLE_MANIFEST.id }]);
    expect((await signInToApp(admin, app)).consentAsked).toBe(false);
  });

  it('is for good once the delay ended', async () => {
    await signInToApp(admin, app);
    await removeApp(core, admin, SAMPLE_MANIFEST.id);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(later());

    const restored = await act(core, admin, 'administration', 'restore-app', {
      input: { app: SAMPLE_MANIFEST.id },
    });
    expect(restored.status).toBe(409);
    await core.purgeRemovals();
    vi.useRealTimers();

    expect(consents()).toEqual([]);
  });

  it('is purged by enrolling it again, which asks for consent again', async () => {
    await signInToApp(admin, app);
    await removeApp(core, admin, SAMPLE_MANIFEST.id);

    await enrollApp(core, admin, app);

    expect(await apps()).toHaveLength(1);
    expect(consents()).toEqual([]);
  });

  it('offers no undo when its files go with it', async () => {
    const done = await removeApp(core, admin, SAMPLE_MANIFEST.id, true);

    expect(await done.json()).not.toHaveProperty('undo');
  });
});

describe('a removed native client', () => {
  const clients = async () =>
    listOf(await pageOf(core, admin, 'administration', 'apps'), 'clients');

  it('stays listed, and is enrolled again from there', async () => {
    await enrollNativeClient(core, admin, CLIENT);
    await removeNativeClient(core, admin, CLIENT.id);

    expect(await clients()).toMatchObject([
      { description: 'Removed. Nobody can sign in to it', actions: [{ id: 'restore-client' }] },
    ]);
    const restored = await act(core, admin, 'administration', 'restore-client', {
      in: { list: 'clients', item: CLIENT.id },
    });
    expect(restored.status).toBe(200);
    expect(await clients()).toMatchObject([{ actions: [{ id: 'remove-client' }] }]);
  });
});

import {
  CORE_STORAGE_PATHS,
  fillPath,
  MAX_STORED_FILE_BYTES,
  type StoredFile,
} from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS, type EnrolledAppList } from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { appTokenOf, SAMPLE_MANIFEST, startTestApp, type TestApp } from '../../support/test-app';
import {
  enrollApp as enrollTestApp,
  register,
  startTestCore,
  type TestCore,
} from '../../support/test-core';
import { uploadForm } from '../../support/upload-form';

let core: TestCore;
let apps: TestApp[];
let admin: TestBrowser;

beforeEach(async () => {
  core = await startTestCore();
  apps = [];
  admin = createTestBrowser();
  await register(core, admin, 'ada@example.com');
});

afterEach(async () => {
  for (const app of apps) await app.close();
  await core.close();
});

/** Enrolls a new sample app (its own id) and returns its own access token. */
async function enrollApp(): Promise<string> {
  const app = await startTestApp(core.url, {
    manifest: { ...SAMPLE_MANIFEST, id: `notes-${apps.length + 1}` },
  });
  apps.push(app);
  await enrollTestApp(core, admin, app);
  return appTokenOf(app);
}

/** A request from an app's server, with its own access token. */
const asApp = (token: string | undefined, init: RequestInit = {}) => ({
  ...init,
  headers: token ? { authorization: `Bearer ${token}` } : {},
});

const fileUrl = (fileId: string) => core.api(fillPath(CORE_STORAGE_PATHS.file, { fileId }));
const publicUrl = (fileId: string) => core.api(fillPath(CORE_STORAGE_PATHS.publicFile, { fileId }));
/** Any file: the storage never looks into it. */
const smallFile = (content: string = 'hello', type = 'text/plain') => new Blob([content], { type });

function upload(token: string | undefined, file: Blob, visibility = 'public') {
  return fetch(
    core.api(CORE_STORAGE_PATHS.files),
    asApp(token, { method: 'POST', body: uploadForm(file, { visibility }) }),
  );
}

async function uploaded(token: string, file: Blob, visibility = 'public') {
  const response = await upload(token, file, visibility);
  expect(response.status).toBe(201);
  return (await response.json()) as StoredFile;
}

describe('upload', () => {
  it('keeps any file byte for byte, with its declared type', async () => {
    const token = await enrollApp();
    const content = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x00, 0xff]);

    const stored = await uploaded(
      token,
      new Blob([content], { type: 'application/PDF' }),
      'private',
    );

    expect(stored).toMatchObject({
      visibility: 'private',
      contentType: 'application/pdf',
      size: content.byteLength,
      publicUrl: null,
    });
    const read = await fetch(fileUrl(stored.id), asApp(token));
    expect(new Uint8Array(await read.arrayBuffer())).toEqual(content);
  });

  it('never trusts a declared type that is not one', async () => {
    const token = await enrollApp();

    const stored = await uploaded(token, smallFile('x', 'text/html\r\nx-injected: 1'));

    expect(stored.contentType).toBe('application/octet-stream');
  });

  it('refuses files over its limit', async () => {
    const token = await enrollApp();
    const oversized = new Blob([new Uint8Array(MAX_STORED_FILE_BYTES + 1)]);

    expect((await upload(token, oversized)).status).toBe(413);
  });

  it('requires valid app token and a visibility', async () => {
    const token = await enrollApp();
    const file = smallFile();

    expect((await upload(undefined, file)).status).toBe(401);
    expect((await upload('not-a-token', file)).status).toBe(401);
    expect((await upload(token, file, 'shared')).status).toBe(400);
  });
});

describe('serving', () => {
  it('serves public files to anyone, cacheable and embeddable cross-origin', async () => {
    const token = await enrollApp();
    const stored = await uploaded(token, smallFile());

    const response = await fetch(publicUrl(stored.id));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/plain');
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(response.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('serves content inert: a page never runs as the core', async () => {
    const token = await enrollApp();
    const stored = await uploaded(token, smallFile('<script></script>', 'text/html'));

    const response = await fetch(publicUrl(stored.id));

    expect(response.headers.get('content-type')).toBe('text/html');
    expect(response.headers.get('content-security-policy')).toMatch(/^sandbox; default-src 'none'/);
  });

  it('keeps private files off the public URL, for their owner only', async () => {
    const token = await enrollApp();
    const stored = await uploaded(token, smallFile(), 'private');
    expect(stored.publicUrl).toBeNull();

    expect((await fetch(publicUrl(stored.id))).status).toBe(404);
    const owned = await fetch(fileUrl(stored.id), asApp(token));
    expect(owned.status).toBe(200);
    expect(owned.headers.get('cache-control')).toBe('private, no-store');
    expect(await owned.text()).toBe('hello');
    expect((await fetch(fileUrl(stored.id))).status).toBe(401);
  });

  it('lets only the owning app read and delete a file', async () => {
    const owner = await enrollApp();
    const other = await enrollApp();
    const stored = await uploaded(owner, smallFile());
    const remove = (token: string) => fetch(fileUrl(stored.id), asApp(token, { method: 'DELETE' }));

    expect((await fetch(fileUrl(stored.id), asApp(other))).status).toBe(404);
    expect((await remove(other)).status).toBe(404);
    expect((await fetch(fileUrl(stored.id), asApp(owner))).status).toBe(200);

    expect((await remove(owner)).status).toBe(204);
    expect((await fetch(fileUrl(stored.id), asApp(owner))).status).toBe(404);
    expect((await fetch(publicUrl(stored.id))).status).toBe(404);
  });
});

describe('lifecycle', () => {
  /** Revokes the first app, deleting its files when asked. */
  async function revokeFirstApp(deleteFiles: boolean) {
    const { apps: enrolled } = (await (
      await admin.request(core.api(CORE_WEB_API_PATHS.apps))
    ).json()) as EnrolledAppList;
    const appId = enrolled[0]?.id ?? '';
    const revocation = await admin.request(
      core.api(`${fillPath(CORE_WEB_API_PATHS.app, { appId })}?deleteFiles=${deleteFiles}`),
      { method: 'DELETE' },
    );
    expect(revocation.status).toBe(204);
  }

  it('keeps the files of a revoked app, for it once enrolled again', async () => {
    const previous = await enrollApp();
    const stored = await uploaded(previous, smallFile(), 'private');

    await revokeFirstApp(false);
    expect((await fetch(fileUrl(stored.id), asApp(previous))).status).toBe(401);

    const [app] = apps;
    if (!app) throw new Error('No app.');
    await enrollTestApp(core, admin, app);
    const current = await appTokenOf(app);
    expect((await fetch(fileUrl(stored.id), asApp(current))).status).toBe(200);
  });

  it('deletes the files of a revoked app when asked', async () => {
    const token = await enrollApp();
    const stored = await uploaded(token, smallFile());

    await revokeFirstApp(true);

    expect((await fetch(publicUrl(stored.id))).status).toBe(404);
    expect((await upload(token, smallFile())).status).toBe(401);
  });
});

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PLATFORM_VERSION } from '@ismou-workspace/contracts';
import {
  CORE_UPDATE_API_PATHS,
  type CoreReleaseSchema,
  type CoreStatus,
  MARKETPLACE_API_PATHS,
} from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { c as createTar } from 'tar';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import {
  isLater,
  type LauncherState,
  stateFile,
  type UpdateMessage,
} from '../../../src/modules/core-update/launcher.protocol';
import { installations } from '../../../src/modules/marketplace/installation.entity';
import { register, startTestCore, type TestCore } from '../../support/test-core';

const RELEASES = 'https://github.com/ismou-workspace/core';
const RELEASE_URL =
  'https://raw.githubusercontent.com/ismou-workspace/core/HEAD/ismou-release.json';
const BUNDLE_URL = 'https://github.com/ismou-workspace/core/releases/download/v0.11.2/core.tar.gz';

/** A release of the core as its repository publishes it: laid out like the image's `/app`. */
async function createBundle(version: string) {
  const folder = await mkdtemp(join(tmpdir(), 'ismou-core-bundle-'));
  await mkdir(join(folder, 'dist'), { recursive: true });
  await writeFile(join(folder, 'dist/server.mjs'), `// Ismou ${version}\n`);
  await writeFile(join(folder, 'version.json'), JSON.stringify({ version }));
  const archive = join(folder, 'bundle.tar.gz');
  await createTar({ gzip: true, file: archive, cwd: folder, portable: true }, [
    'dist',
    'version.json',
  ]);
  const bytes = await readFile(archive);
  await rm(folder, { recursive: true, force: true });
  return { bytes, sha256: createHash('sha256').update(bytes).digest('hex') };
}

let core: TestCore;
let admin: TestBrowser;
let home: string;
let appsFolder: string;
let release: z.input<typeof CoreReleaseSchema> | undefined;
let bundle: Uint8Array;
let sent: UpdateMessage[];

async function start({
  launcher = true,
  releaseVersion = '0.11.2',
  runtime = 1,
  platform = PLATFORM_VERSION,
} = {}) {
  home = await mkdtemp(join(tmpdir(), 'ismou-core-home-'));
  appsFolder = await mkdtemp(join(tmpdir(), 'ismou-apps-'));
  const created = await createBundle(releaseVersion);
  bundle = created.bytes;
  release = {
    version: releaseVersion,
    platform,
    runtime,
    notes: 'https://github.com/ismou-workspace/core/releases/tag/v0.11.2',
    bundle: { url: BUNDLE_URL, sha256: created.sha256 },
  };
  sent = [];
  core = await startTestCore({
    config: {
      apps: {
        folder: appsFolder,
        runtimeModules: resolve(import.meta.dirname, '../../../node_modules'),
        sandbox: true,
      },
      updates: { home, releasesUrl: RELEASES, launcher },
    },
    launcher: launcher ? { send: (message) => sent.push(message) } : undefined,
    repositoryFetch: async (input) => {
      const { url } = new Request(input);
      if (url === RELEASE_URL && release) return Response.json(release);
      if (url === BUNDLE_URL) return new Response(bundle);
      return new Response('Not found', { status: 404 });
    },
  });
  admin = createTestBrowser();
  await register(core, admin, 'ada@example.com');
}

afterEach(async () => {
  await core.close();
  await rm(home, { recursive: true, force: true, maxRetries: 5 });
  await rm(appsFolder, { recursive: true, force: true, maxRetries: 5 });
});

const url = (fresh = false) =>
  core.api(`${CORE_UPDATE_API_PATHS.update}${fresh ? '?fresh=true' : ''}`);
const status = async (fresh = false) =>
  (await (await admin.request(url(fresh))).json()) as CoreStatus;
const update = () => admin.request(url(), { method: 'POST' });

describe('the core’s status', () => {
  it('passes on what a release says it changes, by language', async () => {
    await start();
    const highlights = { en: ['Backups'], fr: ['Sauvegardes'] };
    release = { ...(release as NonNullable<typeof release>), highlights };

    expect((await status(true)).release).toMatchObject({ highlights });
  });

  it('says why it can’t update itself', async () => {
    await start({ launcher: false });

    expect(await status()).toMatchObject({
      updatable: false,
      reason: 'This Ismou runs without its launcher: update it as it was installed.',
    });
  });

  it('offers the latest release', async () => {
    await start();
    expect(await status()).toEqual({
      version: '0.11.0',
      updatable: true,
      reason: null,
      release: {
        status: 'available',
        version: '0.11.2',
        notes: 'https://github.com/ismou-workspace/core/releases/tag/v0.11.2',
        apps: [],
      },
      update: { state: 'idle', version: null, error: null },
      lastUpdate: null,
    });
  });

  it('is up to date when no later release is out', async () => {
    await start({ releaseVersion: '0.11.0' });
    expect((await status()).release).toEqual({ status: 'up-to-date' });
  });

  it('says a release for another runtime needs a new image', async () => {
    await start({ runtime: 2 });
    const { release: offered } = await status();
    expect(offered.status === 'unavailable' && offered.reason).toContain('needs a new image');
  });

  it('names the installed apps a release speaking another platform line would change', async () => {
    const nextLine = `${Number(PLATFORM_VERSION.split('.')[0]) + 1}.0.0`;
    await start({ releaseVersion: '0.12.0', platform: nextLine });
    const installed = (appId: string, platform: string) => ({
      appId,
      repositoryId: null,
      package: {
        id: appId,
        name: appId === 'notes' ? 'Notes' : 'Mail',
        version: '1.0.0',
        format: 1 as const,
        platform,
        runtime: 1,
        bundle: { url: `${appId}.tar.gz`, sha256: 'a'.repeat(64) },
      },
      installedBy: null,
      installedAt: new Date(),
    });
    core.database.insert(installations).values(installed('notes', PLATFORM_VERSION)).run();
    core.database.insert(installations).values(installed('mail', nextLine)).run();
    // Notes, with no repository offering a release for that line, waits for one; Mail runs on.
    expect((await status()).release).toMatchObject({
      status: 'available',
      apps: [{ appId: 'notes', name: 'Notes', updatesTo: null }],
    });
  });

  it('tells how the launcher’s last restart went', async () => {
    await start();
    const state: LauncherState = {
      current: null,
      lastUpdate: {
        from: '0.11.0',
        to: '0.11.1',
        outcome: 'rolled-back',
        error: 'Error: no such table',
        at: new Date().toISOString(),
      },
    };
    await writeFile(stateFile(home), JSON.stringify(state));
    expect((await status()).lastUpdate).toEqual(state.lastUpdate);
  });

  it('is for administrators of apps', async () => {
    await start();
    const member = createTestBrowser();
    await register(core, member, 'grace@example.com');
    expect((await member.request(url())).status).toBe(403);
    expect((await member.request(url(), { method: 'POST' })).status).toBe(403);
  });
});

describe('updating the core', () => {
  it('downloads the release, then has the launcher restart on it; apps wait meanwhile', async () => {
    await start();
    const response = await update();
    expect(response.status).toBe(202);
    expect(((await response.json()) as CoreStatus).update).toMatchObject({
      state: 'downloading',
      version: '0.11.2',
    });

    // A real download and unpacking: slower than a second when every suite runs at once.
    await vi.waitFor(() => expect(sent).toHaveLength(1), { timeout: 10_000 });
    const folder = join(home, 'versions', '0.11.2');
    expect(sent).toEqual([{ type: 'ismou:update', version: '0.11.2', folder }]);
    expect(await readFile(join(folder, 'dist/server.mjs'), 'utf8')).toBe('// Ismou 0.11.2\n');
    expect(existsSync(join(folder, 'node_modules'))).toBe(true);
    expect((await status()).update.state).toBe('restarting');

    const refused = await admin.sendJson(core.api(MARKETPLACE_API_PATHS.installations), {
      repositoryId: 'anything',
    });
    expect(refused.status).toBe(409);
    expect((await update()).status).toBe(409);
  });

  it('refuses a bundle that isn’t the one the release names', async () => {
    await start();
    bundle = new TextEncoder().encode('tampered');
    expect((await update()).status).toBe(202);
    await vi.waitFor(async () => expect((await status()).update.error).toContain('SHA-256'));
    expect((await status()).update.state).toBe('idle');
    expect(sent).toEqual([]);
  });

  it('is refused without the launcher', async () => {
    await start({ launcher: false });
    expect((await status()).updatable).toBe(false);
    expect((await update()).status).toBe(409);
  });

  it('is refused when up to date', async () => {
    await start({ releaseVersion: '0.11.0' });
    expect((await update()).status).toBe(409);
  });
});

describe('isLater', () => {
  it('orders prereleases as SemVer does, below their release', () => {
    expect(isLater('1.0.0-next.2', '1.0.0-next.1')).toBe(true);
    expect(isLater('1.0.0-next.10', '1.0.0-next.9')).toBe(true);
    expect(isLater('1.0.0', '1.0.0-next.9')).toBe(true);
    expect(isLater('1.0.0-next.1', '1.0.0')).toBe(false);
    expect(isLater('1.0.0-next.1', '1.0.0-next.1')).toBe(false);
  });
});

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { type AddressInfo, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  APP_BUNDLE_SERVER,
  APP_PROTOCOL_PATHS,
  type AppManifest,
  type AppPackage,
  type AppPackageInput,
  fillPath,
  PLATFORM_VERSION,
  type SettingsPage,
} from '@ismou-workspace/contracts';
import {
  type AppRepository,
  type AppRepositoryList,
  CORE_WEB_API_PATHS,
  type EnrolledAppList,
  type Installation,
  type InstallationList,
  MARKETPLACE_API_PATHS,
} from '@ismou-workspace/core-contracts';
import { createSilentLogger } from '@ismou-workspace/server-kit';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { Hono } from 'hono';
import { c as createTar } from 'tar';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REMOVAL_UNDO_MS } from '../../../src/modules/apps/removal';
import { listenOnAppPorts } from '../../../src/modules/marketplace/app-listeners';
import type {
  AppProcessSpec,
  AppSupervisor,
} from '../../../src/modules/marketplace/app-process.supervisor';
import { installations } from '../../../src/modules/marketplace/installation.entity';
import { act, readPage, restartApp, uninstallApp } from '../../support/core-settings';
import { fetchByHost } from '../../support/fetch-by-host';
import { startTestApp, type TestApp } from '../../support/test-app';
import { register, startTestCore, type TestCore } from '../../support/test-core';

const REPOSITORY = 'https://github.com/acme/notes';
const FILES_URL = 'https://raw.githubusercontent.com/acme/notes/HEAD';
const PACKAGE_URL = `${FILES_URL}/ismou-app.json`;

/** A bundle as a repository publishes it: its server's module, and its hash. */
async function createBundle(version: string) {
  const folder = await mkdtemp(join(tmpdir(), 'ismou-bundle-'));
  await mkdir(join(folder, 'api/dist'), { recursive: true });
  await writeFile(join(folder, APP_BUNDLE_SERVER), `// Notes ${version}\n`);
  await mkdir(join(folder, 'web/dist'), { recursive: true });
  await writeFile(join(folder, 'web/dist/index.html'), '<!doctype html>');
  const archive = join(folder, 'bundle.tar.gz');
  await createTar({ gzip: true, file: archive, cwd: folder, portable: true }, ['api', 'web']);
  const bytes = await readFile(archive);
  await rm(folder, { recursive: true, force: true });
  return { bytes, sha256: createHash('sha256').update(bytes).digest('hex') };
}

/** Platform versions around the core's: a later one of its line, one of the line before. */
const [MAJOR, MINOR, PATCH] = PLATFORM_VERSION.split('.').map(Number) as [number, number, number];
const LATER_PLATFORM = `${MAJOR}.${MINOR}.${PATCH + 1}`;
const OLDER_PLATFORM = '0.9.0';

const notesPackage = (
  version: string,
  sha256: string,
  platform = PLATFORM_VERSION,
): AppPackageInput => ({
  id: 'notes',
  name: 'Notes',
  version,
  icon: 'icon.svg',
  format: 1,
  platform,
  runtime: 1,
  bundle: { url: `notes-${version}.tar.gz`, sha256 },
});

/** Routes of the sample app showing the cookies it gets, and setting some. */
const cookieRoutes = new Hono()
  .get('/cookies', (context) => context.text(context.req.header('cookie') ?? ''))
  .get('/set-cookies', (context) => {
    context.header('set-cookie', 'ismou_notes_session=mine; Path=/', { append: true });
    context.header('set-cookie', 'ismou_core_session=forged; Path=/', { append: true });
    return context.body(null, 204);
  });

/**
 * Stands in for the real supervisor: what the core asked it to run, served by a sample app of
 * the platform (`startTestApp`) at the URL the core gave it.
 */
function createFakeSupervisor() {
  const running = new Map<string, TestApp>();
  const started: AppProcessSpec[] = [];
  const supervisor: Pick<AppSupervisor, 'start' | 'stop' | 'status'> = {
    async start(spec) {
      await running.get(spec.appId)?.close();
      started.push(spec);
      if (!existsSync(spec.server)) throw new Error('No server to run.');
      const coreUrl = spec.env.CORE_URL ?? '';
      running.set(
        spec.appId,
        await startTestApp(coreUrl, { publicUrl: spec.publicUrl, routes: cookieRoutes }),
      );
    },
    async stop(appId) {
      await running.get(appId)?.close();
      running.delete(appId);
    },
    status(appId) {
      const app = running.get(appId);
      return app
        ? { state: 'running', error: null, port: Number(new URL(app.serverUrl).port) }
        : undefined;
    },
  };
  return { supervisor, running, started };
}

let core: TestCore;
let admin: TestBrowser;
let fake: ReturnType<typeof createFakeSupervisor>;
let appsFolder: string;
/** What the repository publishes: its package, and its files. */
let published: { package?: AppPackageInput; files: Map<string, Uint8Array> };

/** The subdomains of the core that don't reach it (no DNS record, certificate or route). */
const unreachable = new Set<string>();

async function start({
  runsApps = true,
  localhost = true,
  backgroundJobs = false,
  ports = undefined as { first: number; last: number } | undefined,
} = {}) {
  unreachable.clear();
  fake = createFakeSupervisor();
  appsFolder = await mkdtemp(join(tmpdir(), 'ismou-workspace-'));
  const bundle = await createBundle('1.0.0');
  published = {
    package: notesPackage('1.0.0', bundle.sha256),
    files: new Map([[`${FILES_URL}/notes-1.0.0.tar.gz`, bundle.bytes]]),
  };
  core = await startTestCore({
    config: runsApps
      ? {
          apps: {
            folder: appsFolder,
            runtimeModules: resolve(import.meta.dirname, '../../../node_modules'),
            sandbox: true,
            ...(ports && { ports }),
          },
        }
      : {},
    supervisor: fake.supervisor,
    localhost,
    backgroundJobs,
    repositoryFetch: async (input) => {
      const { url } = new Request(input);
      if (new URL(url).hostname.endsWith('.localhost')) {
        const { hostname } = new URL(url);
        if (unreachable.has(hostname)) throw new TypeError(`getaddrinfo ENOTFOUND ${hostname}`);
        return fetchByHost(url);
      }
      if (url.endsWith('/ismou-app.json') && published.package) {
        return Response.json(published.package);
      }
      const file = published.files.get(url);
      return file ? new Response(file) : new Response('Not found', { status: 404 });
    },
  });
  admin = createTestBrowser();
  await register(core, admin, 'ada@example.com');
}

afterEach(async () => {
  for (const app of fake.running.values()) await app.close();
  await core.close();
  await rm(appsFolder, { recursive: true, force: true, maxRetries: 5 });
});

/** Where an app the core runs lives (A14): its own subdomain. */
const appUrl = (id = 'notes') => core.url.replace('//localhost', `//${id}.localhost`);

const json = async <T>(response: Response | Promise<Response>) =>
  (await (await response).json()) as T;

const addRepository = () =>
  json<AppRepository>(
    admin.sendJson(core.api(MARKETPLACE_API_PATHS.repositories), { url: REPOSITORY }),
  );

const install = (repositoryId: string) =>
  admin.sendJson(core.api(MARKETPLACE_API_PATHS.installations), { repositoryId });

const installation = (appId = 'notes') =>
  core.api(fillPath(MARKETPLACE_API_PATHS.installation, { appId }));

const listInstallations = async () =>
  (await json<InstallationList>(admin.request(core.api(MARKETPLACE_API_PATHS.installations))))
    .installations;

/** Waits for the marketplace to be done with the app (it installs in the background). */
const settled = (expected: Partial<Installation>) =>
  vi.waitFor(
    async () => {
      const [notes] = await listInstallations();
      expect(notes).toMatchObject(expected);
      return notes as Installation;
    },
    { timeout: 15_000, interval: 50 },
  );

// Installs run in the background: slower when every suite runs at once.
describe('the marketplace', { timeout: 20_000 }, () => {
  beforeEach(() => start());

  it('lists what the repositories offer, to administrators only', async () => {
    const member = createTestBrowser();
    await register(core, member, 'grace@example.com');
    expect((await member.request(core.api(MARKETPLACE_API_PATHS.repositories))).status).toBe(403);

    const repository = await addRepository();
    expect(repository.listing).toEqual({
      status: 'available',
      package: published.package,
      iconUrl: `${FILES_URL}/icon.svg`,
      compatibility: 'compatible',
    });
    const { repositories } = await json<AppRepositoryList>(
      admin.request(core.api(MARKETPLACE_API_PATHS.repositories)),
    );
    expect(repositories.map(({ url }) => url)).toEqual([REPOSITORY]);
    expect(
      (await admin.sendJson(core.api(MARKETPLACE_API_PATHS.repositories), { url: REPOSITORY }))
        .status,
    ).toBe(409);
  });

  it('says why a repository offers nothing', async () => {
    published.package = undefined;
    expect((await addRepository()).listing).toEqual({
      status: 'unavailable',
      reason: `No ismou-app.json at ${PACKAGE_URL} (404).`,
    });
    const invalid = await admin.sendJson(core.api(MARKETPLACE_API_PATHS.repositories), {
      url: 'https://github.com/acme',
    });
    expect(invalid.status).toBe(400);
  });

  it('offers only apps built for its runtime', async () => {
    published.package = { ...(published.package as AppPackageInput), runtime: 2 };
    expect((await addRepository()).listing).toEqual({
      status: 'unavailable',
      reason: 'Notes 1.0.0 needs runtime 2: this Ismou runs runtime 1.',
    });
  });

  it('downloads an app, runs it under its address, and enrolls it', async () => {
    const repository = await addRepository();
    const response = await install(repository.id);
    expect(response.status).toBe(202);
    expect((await response.json()) as Installation).toMatchObject({
      appId: 'notes',
      url: appUrl(),
      state: 'installing',
    });
    await settled({ state: 'running', enrolled: true, version: '1.0.0' });

    const [spec] = fake.started;
    expect(spec?.publicUrl).toBe(appUrl());
    expect(spec?.env).toEqual({
      NODE_ENV: 'production',
      PUBLIC_URL: appUrl(),
      CORE_URL: core.url,
      CORE_INTERNAL_URL: 'http://127.0.0.1:0',
    });
    expect(await readFile(spec?.server ?? '', 'utf8')).toBe('// Notes 1.0.0\n');
    expect(spec?.dataFolder).toBe(join(appsFolder, 'notes', 'data'));

    // Browsers reach it through the core, at its own address.
    const manifest = await json<AppManifest>(
      fetchByHost(`${appUrl()}${APP_PROTOCOL_PATHS.manifest}`),
    );
    expect(manifest.url).toBe(appUrl());
    const { apps } = await json<EnrolledAppList>(admin.request(core.api(CORE_WEB_API_PATHS.apps)));
    expect(apps.map(({ id, url }) => ({ id, url }))).toEqual([{ id: 'notes', url: appUrl() }]);

    expect((await install(repository.id)).status).toBe(409);
  });

  it('gives an app its own cookies only, never the core session', async () => {
    const repository = await addRepository();
    await install(repository.id);
    await settled({ state: 'running' });

    const cookies = await fetchByHost(`${appUrl()}/cookies`, {
      cookie: 'ismou_core_session=core; ismou_notes_session=notes; ismou_other_session=x',
    });
    expect(await cookies.text()).toBe('ismou_notes_session=notes');
    const set = await fetchByHost(`${appUrl()}/set-cookies`);
    expect(set.headers.getSetCookie()).toEqual(['ismou_notes_session=mine; Path=/']);
  });

  it("refuses an app taking the core's id", async () => {
    published.package = { ...(published.package as AppPackageInput), id: 'oidc' };
    const repository = await addRepository();
    expect((await install(repository.id)).status).toBe(409);
  });

  it('refuses a bundle that is not the one its package names', async () => {
    const other = await createBundle('evil');
    published.files.set(`${FILES_URL}/notes-1.0.0.tar.gz`, other.bytes);
    const repository = await addRepository();
    await install(repository.id);
    const failed = await settled({ state: 'failed' });
    expect(failed.error).toContain('another SHA-256');
    expect(fake.started).toEqual([]);
  });

  it('answers for an app that does not run, and leaves other paths to the core', async () => {
    const repository = await addRepository();
    await install(repository.id);
    await settled({ state: 'running' });
    await fake.supervisor.stop('notes');
    const stopped = await fetchByHost(`${appUrl()}/`);
    expect(stopped.status).toBe(503);
    expect((await fetchByHost(`${appUrl('other')}/`)).status).toBe(404);
  });

  it('updates an app to what its repository publishes now, its data kept', async () => {
    const repository = await addRepository();
    await install(repository.id);
    await settled({ state: 'running' });
    await writeFile(join(appsFolder, 'notes', 'data', 'notes.db'), 'data');

    const bundle = await createBundle('1.1.0');
    published.package = notesPackage('1.1.0', bundle.sha256);
    published.files.set(`${FILES_URL}/notes-1.1.0.tar.gz`, bundle.bytes);
    const response = await admin.request(installation(), { method: 'PUT' });
    expect(response.status).toBe(202);
    await settled({ state: 'running', version: '1.1.0' });

    expect(await readFile(fake.started[1]?.server ?? '', 'utf8')).toBe('// Notes 1.1.0\n');
    // The previous version's files go; the data stays.
    const kept = await readdir(join(appsFolder, 'notes'));
    expect(kept.sort()).toEqual([`bundle-${bundle.sha256.slice(0, 16)}`, 'data']);
    expect(await readFile(join(appsFolder, 'notes', 'data', 'notes.db'), 'utf8')).toBe('data');
  });

  it('restarts an app on the version it runs, even with a newer one published', async () => {
    const repository = await addRepository();
    await install(repository.id);
    await settled({ state: 'running' });

    const bundle = await createBundle('1.1.0');
    published.package = notesPackage('1.1.0', bundle.sha256);
    published.files.set(`${FILES_URL}/notes-1.1.0.tar.gz`, bundle.bytes);
    const response = await restartApp(core, admin, 'notes');
    expect(response.status).toBe(200);
    await vi.waitFor(() => expect(fake.started).toHaveLength(2));
    await settled({ state: 'running', version: '1.0.0' });
    expect(await readFile(fake.started[1]?.server ?? '', 'utf8')).toBe('// Notes 1.0.0\n');
  });

  it('uninstalls an app, its data too when asked', async () => {
    const repository = await addRepository();
    await install(repository.id);
    await settled({ state: 'running', enrolled: true });

    const response = await uninstallApp(core, admin, 'notes', true);
    expect(response.status).toBe(200);
    expect(fake.running.size).toBe(0);
    expect(existsSync(join(appsFolder, 'notes'))).toBe(false);
    expect(await listInstallations()).toEqual([]);
    const { apps } = await json<EnrolledAppList>(admin.request(core.api(CORE_WEB_API_PATHS.apps)));
    expect(apps).toEqual([]);
  });

  it('brings back an app just uninstalled, its data kept, and forgets it later', async () => {
    const repository = await addRepository();
    await install(repository.id);
    await settled({ state: 'running', enrolled: true });
    await writeFile(join(appsFolder, 'notes', 'data', 'notes.db'), 'data');

    await uninstallApp(core, admin, 'notes');
    expect(await listInstallations()).toEqual([]);
    expect(fake.running.size).toBe(0);

    const restored = await act(core, admin, 'administration', 'restore-app', {
      input: { app: 'notes' },
    });
    expect(restored.status).toBe(200);
    await settled({ state: 'running', enrolled: true });

    await uninstallApp(core, admin, 'notes');
    await core.purgeRemovals(new Date(Date.now() + REMOVAL_UNDO_MS + 1_000));
    expect(await readdir(join(appsFolder, 'notes'))).toEqual(['data']);
  });
});

describe('a core that runs no apps', () => {
  beforeEach(() => start({ runsApps: false }));

  it('lists repositories but installs nothing', async () => {
    const repository = await addRepository();
    expect((await install(repository.id)).status).toBe(409);
  });
});

describe('where installed apps live', { timeout: 30_000 }, () => {
  beforeEach(() => start());

  const subdomainUrl = () => core.url.replace('//localhost', '//notes.localhost');

  it('is a subdomain of its own, where the core passes its requests on', async () => {
    const repository = await addRepository();
    await install(repository.id);
    await settled({ state: 'running', enrolled: true, url: subdomainUrl() });

    expect(fake.started.at(-1)?.publicUrl).toBe(subdomainUrl());
    const manifest = await json<AppManifest>(
      fetchByHost(`${subdomainUrl()}${APP_PROTOCOL_PATHS.manifest}`),
    );
    expect(manifest.url).toBe(subdomainUrl());
    const { apps } = await json<EnrolledAppList>(admin.request(core.api(CORE_WEB_API_PATHS.apps)));
    expect(apps.map(({ url }) => url)).toEqual([subdomainUrl()]);
    expect((await fetchByHost(core.url.replace('//localhost', '//other.localhost'))).status).toBe(
      404,
    );
  });

  it('installs no app whose subdomain doesn’t reach the core', async () => {
    const repository = await addRepository();
    unreachable.add('notes.localhost');

    const refused = await install(repository.id);

    expect(refused.status).toBe(400);
    const message = await refused.text();
    expect(message).toContain(`${new URL(subdomainUrl()).host} (getaddrinfo ENOTFOUND`);
    expect(message).toContain(subdomainUrl());
    expect(await listInstallations()).toEqual([]);
  });

  it('says on the apps page which subdomains stopped reaching the core', async () => {
    const repository = await addRepository();
    await install(repository.id);
    await settled({ state: 'running', enrolled: true });
    const notices = async () => {
      const response = await readPage(core, admin, 'administration', 'apps');
      const { blocks } = (await response.json()) as SettingsPage;
      return blocks.flatMap((block) => (block.block === 'notice' ? [block.title] : []));
    };
    expect(await notices()).toEqual([]);

    unreachable.add('notes.localhost');

    expect(await notices()).toEqual([`${new URL(subdomainUrl()).host} don’t reach this server.`]);
  });

  it('needs only the subdomains of its apps, no wildcard', async () => {
    unreachable.add('other.localhost');
    const repository = await addRepository();

    expect((await install(repository.id)).status).toBe(202);
    await settled({ state: 'running', enrolled: true, url: subdomainUrl() });
  });
});

describe('at an IP address', { timeout: 30_000 }, () => {
  let listeners: ReturnType<typeof listenOnAppPorts> | undefined;
  let port: number;

  /** A port free now, for the range of one app. */
  const freePort = () =>
    new Promise<number>((resolve) => {
      const server = createServer().listen(0, () => {
        const { port: found } = server.address() as AddressInfo;
        server.close(() => resolve(found));
      });
    });

  beforeEach(async () => {
    port = await freePort();
    await start({ localhost: false, ports: { first: port, last: port } });
    listeners = listenOnAppPorts({
      ports: { first: port, last: port },
      corePort: 0,
      fetch: core.app.fetch,
      upgrade: core.app.upgrade,
      logger: createSilentLogger(),
    });
  });
  afterEach(() => listeners?.close());

  const atPort = () => `http://127.0.0.1:${port}`;

  it('gives each app a port of its own, which it keeps', async () => {
    const repository = await addRepository();
    await install(repository.id);
    await settled({ state: 'running', enrolled: true, url: atPort() });

    const manifest = await json<AppManifest>(fetch(`${atPort()}${APP_PROTOCOL_PATHS.manifest}`));
    expect(manifest.url).toBe(atPort());
    const cookies = await fetch(`${atPort()}/cookies`, {
      headers: { cookie: 'ismou_core_session=core; ismou_notes_session=notes' },
    });
    expect(await cookies.text()).toBe('ismou_notes_session=notes');
    // The core's own port serves the core.
    expect((await fetch(core.api(APP_PROTOCOL_PATHS.manifest))).status).toBe(404);

    await uninstallApp(core, admin, 'notes');
    expect((await fetch(atPort())).status).toBe(404);
    await install(repository.id);
    await settled({ state: 'running', url: atPort() });
  });

  it('refuses another app once the range is full', async () => {
    const repository = await addRepository();
    await install(repository.id);
    await settled({ state: 'running' });
    const bundle = await createBundle('1.0.0');
    published.package = { ...notesPackage('1.0.0', bundle.sha256), id: 'drive', name: 'Drive' };
    const other = await json<AppRepository>(
      admin.sendJson(core.api(MARKETPLACE_API_PATHS.repositories), {
        url: 'https://github.com/acme/drive',
      }),
    );

    const refused = await install(other.id);

    expect(refused.status).toBe(409);
    expect(await refused.text()).toContain('widen APP_PORTS');
  });
});

describe('compatibility with the core', { timeout: 30_000 }, () => {
  beforeEach(() => start());

  const publish = async (version: string, platform: string) => {
    const bundle = await createBundle(version);
    published.package = notesPackage(version, bundle.sha256, platform);
    published.files.set(`${FILES_URL}/notes-${version}.tar.gz`, bundle.bytes);
  };

  it('lists an app speaking a later platform version, and installs it only once the core does', async () => {
    await publish('1.0.0', LATER_PLATFORM);
    const repository = await addRepository();
    expect(repository.listing).toMatchObject({
      status: 'available',
      compatibility: 'core-outdated',
    });

    const refused = await install(repository.id);
    expect(refused.status).toBe(409);
    expect(await refused.text()).toContain('needs the Ismou update');
    expect(await listInstallations()).toEqual([]);
  });

  it('lists an app speaking an older breaking line as needing its own release', async () => {
    await publish('1.0.0', OLDER_PLATFORM);
    const repository = await addRepository();
    expect(repository.listing).toMatchObject({
      status: 'available',
      compatibility: 'app-outdated',
    });
    expect((await install(repository.id)).status).toBe(409);
  });

  it('brings an app that does not run here back with the release that does, by itself', async () => {
    await install((await addRepository()).id);
    await settled({ state: 'running', version: '1.0.0' });
    // The core was updated past it: the version it runs speaks an older line.
    const record = core.database.select().from(installations).all()[0];
    core.database
      .update(installations)
      .set({ package: { ...record?.package, platform: OLDER_PLATFORM } as AppPackage })
      .run();
    published.package = undefined;
    await restartApp(core, admin, 'notes');
    const waiting = await settled({ state: 'waiting' });
    expect(waiting.error).toContain('doesn’t run on this Ismou');

    // Its repository releases one that runs: installed as soon as it is read, nobody asked.
    await publish('1.1.0', PLATFORM_VERSION);
    await listInstallations();
    await settled({ state: 'running', version: '1.1.0', platform: PLATFORM_VERSION });
  });

  it('offers the update of an installed app, saying whether it runs here', async () => {
    await install((await addRepository()).id);
    await settled({ state: 'running', version: '1.0.0' });
    expect((await listInstallations())[0]).toMatchObject({
      platform: PLATFORM_VERSION,
      update: null,
    });

    // Repositories are read again every few minutes.
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      await publish('1.1.0', LATER_PLATFORM);
      vi.setSystemTime(Date.now() + 10 * 60 * 1000);
      expect((await listInstallations())[0]?.update).toEqual({
        version: '1.1.0',
        platform: LATER_PLATFORM,
        compatibility: 'core-outdated',
      });
      const refused = await admin.request(installation(), { method: 'PUT' });
      expect(refused.status).toBe(409);

      await publish('1.0.1', PLATFORM_VERSION);
      vi.setSystemTime(Date.now() + 10 * 60 * 1000);
      expect((await listInstallations())[0]?.update).toMatchObject({
        version: '1.0.1',
        compatibility: 'compatible',
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('reads the repositories of the installed apps again at once, when asked fresh', async () => {
    await install((await addRepository()).id);
    await settled({ state: 'running', version: '1.0.0' });
    expect((await listInstallations())[0]?.update).toBeNull();

    await publish('1.0.1', PLATFORM_VERSION);
    expect((await listInstallations())[0]?.update).toBeNull();

    const fresh = await json<InstallationList>(
      admin.request(core.api(`${MARKETPLACE_API_PATHS.installations}?fresh=true`)),
    );
    expect(fresh.installations[0]?.update).toMatchObject({
      version: '1.0.1',
      compatibility: 'compatible',
    });
  });
});

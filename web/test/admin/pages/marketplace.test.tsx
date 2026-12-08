import {
  type AppAddressing,
  type AppRepository,
  CORE_UPDATE_API_PATHS,
  CORE_WEB_API_PATHS,
  type CoreStatus,
  type EnrolledApp,
  type Installation,
  MARKETPLACE_API_PATHS,
} from '@ismou-workspace/core-contracts';
import { type StubbedRoutes, stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { ADMINISTRATOR, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const REPOSITORY: AppRepository = {
  id: 'repository-1',
  url: 'https://github.com/acme/notes',
  addedAt: '2026-12-01T10:00:00.000Z',
  builtIn: false,
  listing: {
    status: 'available',
    package: {
      id: 'notes',
      name: 'Notes',
      description: 'Quick notes.',
      version: '1.1.0',
      format: 3,
      platform: '0.8.0',
      runtime: 1,
      bundle: { url: 'notes-1.1.0.tar.gz', sha256: 'a'.repeat(64) },
    },
    iconUrl: null,
    compatibility: 'compatible',
  },
};

const INSTALLATION: Installation = {
  appId: 'notes',
  repositoryId: 'repository-1',
  name: 'Notes',
  version: '1.0.0',
  platform: '0.8.0',
  update: { version: '1.1.0', platform: '0.8.0', compatibility: 'compatible' },
  url: 'https://ismou.test/apps/notes',
  state: 'running',
  error: null,
  enrolled: false,
  installedAt: '2026-12-02T10:00:00.000Z',
};

/** Tasks, a second app of its own repository, with an update too. */
const TASKS_REPOSITORY: AppRepository = {
  ...REPOSITORY,
  id: 'repository-2',
  url: 'https://github.com/acme/tasks',
  listing: {
    status: 'available',
    package: {
      id: 'tasks',
      name: 'Tasks',
      description: 'Things to do.',
      version: '2.1.0',
      format: 3,
      platform: '0.8.0',
      runtime: 1,
      bundle: { url: 'tasks-2.1.0.tar.gz', sha256: 'b'.repeat(64) },
    },
    iconUrl: null,
    compatibility: 'compatible',
  },
};

const TASKS: Installation = {
  ...INSTALLATION,
  appId: 'tasks',
  repositoryId: 'repository-2',
  name: 'Tasks',
  version: '2.0.0',
  update: { version: '2.1.0', platform: '0.8.0', compatibility: 'compatible' },
  url: 'https://ismou.test/apps/tasks',
  enrolled: true,
};

/** Notes once enrolled; its update asks for more. */
const NOTES_APP: EnrolledApp = {
  id: 'notes',
  url: 'https://ismou.test/apps/notes',
  name: 'Notes',
  description: null,
  permissions: ['account:read'],
  types: [],
  provides: {},
  iconUrl: 'https://ismou.test/apps/notes/.well-known/ismou/icon.svg',
  kinds: {},
  handles: {},
  listed: true,
  assistant: null,
  providers: {},
  enrolledAt: '2026-12-02T10:00:00.000Z',
  pendingUpdate: null,
};

const ADDRESSING: AppAddressing = {
  mode: 'path',
  examples: { path: 'https://ismou.test/apps/drive', subdomain: 'https://drive.ismou.test' },
};

/** Ismou, up to date and idle. */
const CORE: CoreStatus = {
  version: '0.11.0',
  updatable: true,
  release: { status: 'up-to-date' },
  update: { state: 'idle', version: null, error: null },
  lastUpdate: null,
};

const updatesOf = (fetchMock: ReturnType<typeof stubFetch>) =>
  fetchMock.mock.calls
    .filter(([url, init]) => init?.method === 'PUT' && String(url).includes('/installations/'))
    .map(([url]) => String(url).split('/').at(-1));

const routes = (installations: Installation[], extra: StubbedRoutes = {}): StubbedRoutes => ({
  ...signedIn(ADMINISTRATOR),
  [`GET ${MARKETPLACE_API_PATHS.repositories}`]: () =>
    Response.json({ repositories: [REPOSITORY] }),
  [`GET ${MARKETPLACE_API_PATHS.installations}`]: () => Response.json({ installations }),
  [`GET ${MARKETPLACE_API_PATHS.addressing}`]: () => Response.json(ADDRESSING),
  [`GET ${CORE_UPDATE_API_PATHS.update}`]: () => Response.json(CORE),
  ...extra,
});

describe('the marketplace page', () => {
  it('installs the app of a repository', async () => {
    const fetchMock = stubFetch(
      routes([], {
        [`POST ${MARKETPLACE_API_PATHS.installations}`]: () =>
          Response.json({ ...INSTALLATION, state: 'installing' }, { status: 202 }),
      }),
    );
    renderRoute(CORE_WEB_PATHS.marketplace);

    expect(await screen.findByText('Quick notes.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Install' }));

    await vi.waitFor(() => {
      const install = fetchMock.mock.calls.find(
        ([url, init]) =>
          init?.method === 'POST' && String(url).endsWith(MARKETPLACE_API_PATHS.installations),
      );
      expect(JSON.parse(String(install?.[1]?.body))).toEqual({ repositoryId: 'repository-1' });
    });
  });

  it('offers to enroll a revoked app again, and to update it to its repository version', async () => {
    const fetchMock = stubFetch(
      routes([INSTALLATION], {
        [`POST ${CORE_WEB_API_PATHS.enrollmentReviews}`]: () =>
          Response.json({ error: { message: 'Not reachable.' } }, { status: 502 }),
      }),
    );
    renderRoute(CORE_WEB_PATHS.marketplace);

    expect(await screen.findByText('Not enrolled')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Update to 1.1.0' })).toBeDefined();
    // One update alone still has its bar.
    expect(screen.getByText('An update is available')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Update' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Enroll' }));

    expect(await screen.findByText('Not reachable.')).toBeDefined();
    const review = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith(CORE_WEB_API_PATHS.enrollmentReviews),
    );
    expect(JSON.parse(String(review?.[1]?.body))).toEqual({
      url: 'https://ismou.test/apps/notes',
    });
  });

  it('says why an app failed, and starts it again', async () => {
    const fetchMock = stubFetch(
      routes(
        [
          {
            ...INSTALLATION,
            version: '1.1.0',
            update: null,
            state: 'failed',
            error: 'No database here.',
          },
        ],
        {
          'POST /api/marketplace/installations/notes/restart': () =>
            Response.json({ ...INSTALLATION, state: 'starting' }, { status: 202 }),
        },
      ),
    );
    renderRoute(CORE_WEB_PATHS.marketplace);

    expect(await screen.findByText('No database here.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Notes' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Restart' }));
    await vi.waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) =>
            init?.method === 'POST' && String(url).endsWith('/installations/notes/restart'),
        ),
      ).toBe(true);
    });
  });

  it('updates every app with an update, one after the other', async () => {
    const fetchMock = stubFetch({
      ...routes([{ ...INSTALLATION, enrolled: true }, TASKS]),
      [`GET ${MARKETPLACE_API_PATHS.repositories}`]: () =>
        Response.json({ repositories: [REPOSITORY, TASKS_REPOSITORY] }),
      'PUT /api/marketplace/installations/notes': () =>
        Response.json({ ...INSTALLATION, state: 'installing' }, { status: 202 }),
      'PUT /api/marketplace/installations/tasks': () =>
        Response.json({ ...TASKS, state: 'installing' }, { status: 202 }),
    });
    renderRoute(CORE_WEB_PATHS.marketplace);

    expect(await screen.findByText('2 updates are available')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Update all' }));

    await vi.waitFor(() => expect(updatesOf(fetchMock)).toEqual(['notes', 'tasks']));
  });

  it('opens the review of what an updated app asks for, once its new version runs', {
    timeout: 15_000,
  }, async () => {
    let phase: 'old' | 'installing' | 'new' = 'old';
    const installation = (): Installation =>
      phase === 'old'
        ? { ...INSTALLATION, enrolled: true }
        : phase === 'installing'
          ? { ...INSTALLATION, enrolled: true, state: 'installing' }
          : { ...INSTALLATION, enrolled: true, version: '1.1.0', update: null };
    stubFetch({
      ...routes([]),
      [`GET ${MARKETPLACE_API_PATHS.installations}`]: () => {
        const answer = Response.json({ installations: [installation()] });
        // Installing once, then its new version runs.
        if (phase === 'installing') phase = 'new';
        return answer;
      },
      'PUT /api/marketplace/installations/notes': () => {
        phase = 'installing';
        return Response.json({ ...INSTALLATION, state: 'installing' }, { status: 202 });
      },
      [`GET ${CORE_WEB_API_PATHS.apps}`]: () =>
        Response.json({
          apps: [
            phase === 'new'
              ? {
                  ...NOTES_APP,
                  pendingUpdate: {
                    ...NOTES_APP,
                    permissions: ['account:read', 'drive.item:read'],
                    receivedAt: '2026-12-05T10:00:00.000Z',
                  },
                }
              : NOTES_APP,
          ],
        }),
    });
    renderRoute(CORE_WEB_PATHS.marketplace);

    fireEvent.click(await screen.findByRole('button', { name: 'Update to 1.1.0' }));

    const dialog = await screen.findByRole(
      'dialog',
      { name: 'Notes asks for more' },
      { timeout: 10_000 },
    );
    expect(within(dialog).getByRole('button', { name: 'Approve' })).toBeDefined();
  });

  it('moves the apps to subdomains once confirmed', async () => {
    const fetchMock = stubFetch(
      routes([INSTALLATION], {
        [`PUT ${MARKETPLACE_API_PATHS.addressing}`]: () =>
          Response.json({ ...ADDRESSING, mode: 'subdomain' }),
      }),
    );
    renderRoute(CORE_WEB_PATHS.appSettings);

    expect(await screen.findByText('For example https://ismou.test/apps/drive')).toBeDefined();
    fireEvent.click(screen.getByRole('radio', { name: 'On subdomains' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/https:\/\/drive\.ismou\.test/)).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Move the apps' }));

    await vi.waitFor(() =>
      expect(
        fetchMock.mock.calls.find(
          ([url, init]) =>
            init?.method === 'PUT' && String(url).endsWith(MARKETPLACE_API_PATHS.addressing),
        )?.[1]?.body,
      ).toBe(JSON.stringify({ mode: 'subdomain' })),
    );
  });

  it('waits for Ismou to finish updating before updating an app', async () => {
    const fetchMock = stubFetch(
      routes([INSTALLATION], {
        [`GET ${CORE_UPDATE_API_PATHS.update}`]: () =>
          Response.json({
            ...CORE,
            release: { status: 'available', version: '0.12.0', notes: null, apps: [] },
            update: { state: 'downloading', version: '0.12.0', error: null },
          }),
      }),
    );
    renderRoute(CORE_WEB_PATHS.marketplace);

    const update = await screen.findByRole('button', { name: 'Update to 1.1.0' });
    await vi.waitFor(() => expect(update.hasAttribute('disabled')).toBe(true));
    expect(screen.getByText('Ismou is being updated: apps wait until it is back.')).toBeDefined();
    fireEvent.click(update);
    expect(updatesOf(fetchMock)).toEqual([]);
  });

  it('says which Ismou an update needs, instead of offering it', async () => {
    stubFetch(
      routes([
        {
          ...INSTALLATION,
          update: { version: '1.1.0', platform: '0.8.1', compatibility: 'core-outdated' },
        },
      ]),
    );
    renderRoute(CORE_WEB_PATHS.marketplace);

    expect(await screen.findByText('Needs the Ismou update')).toBeDefined();
    expect(screen.getByText('Notes: update Ismou first.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Update to 1.1.0' })).toBeNull();
  });
});

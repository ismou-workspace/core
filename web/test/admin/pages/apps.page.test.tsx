import { fillPath } from '@ismou-workspace/contracts';
import {
  CORE_UPDATE_API_PATHS,
  CORE_WEB_API_PATHS,
  type CoreStatus,
  type EnrolledApp,
  type Installation,
  MARKETPLACE_API_PATHS,
} from '@ismou-workspace/core-contracts';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { ADMINISTRATOR, EVENT_TYPE, FILE_TYPE, MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CALENDAR: EnrolledApp = {
  id: 'calendar',
  url: 'https://calendar.example.com',
  name: 'Calendar',
  description: 'Your agenda.',
  permissions: ['account:read', 'calendar.event:read'],
  types: [{ ...EVENT_TYPE, version: 1 }],
  provides: { 'calendar.event': { operations: ['list', 'read'] } },
  iconUrl: 'https://calendar.example.com/.well-known/ismou/icon.svg',
  kinds: {},
  handles: {},
  listed: true,
  assistant: null,
  providers: {},
  enrolledAt: '2026-12-02T10:00:00.000Z',
  pendingUpdate: null,
};

const NOTES: EnrolledApp = {
  id: 'notes',
  url: 'https://notes.example.com',
  name: 'Notes',
  description: null,
  permissions: ['account:read'],
  types: [],
  provides: {},
  iconUrl: 'https://notes.example.com/.well-known/ismou/icon.svg',
  kinds: {},
  handles: {},
  listed: true,
  assistant: null,
  providers: {},
  enrolledAt: '2026-12-02T10:00:00.000Z',
  pendingUpdate: null,
};

/** An editor other apps send people to: out of the app switcher. */
const OFFICE: EnrolledApp = {
  id: 'office',
  url: 'https://office.example.com',
  name: 'Office',
  description: null,
  permissions: ['account:read', 'drive.item:read'],
  types: [FILE_TYPE],
  provides: {},
  kinds: {
    'drive.item': [
      { kind: 'document', icon: '/icons/document.svg', template: '/templates/document.docx' },
      { kind: 'spreadsheet', icon: '/icons/spreadsheet.svg' },
    ],
  },
  handles: { 'drive.item': { open: ['document', 'spreadsheet'] } },
  listed: false,
  assistant: null,
  providers: {},
  iconUrl: 'https://office.example.com/.well-known/ismou/icon.svg',
  enrolledAt: '2026-12-02T10:00:00.000Z',
  pendingUpdate: null,
};

/** Ismou with a release waiting. */
const CORE: CoreStatus = {
  version: '0.11.0',
  updatable: true,
  release: {
    status: 'available',
    version: '0.12.0',
    notes: 'https://github.com/ismou-workspace/core/releases/tag/v0.12.0',
    apps: [{ appId: 'notes', name: 'Notes', updatesTo: null }],
  },
  update: { state: 'idle', version: null, error: null },
  lastUpdate: null,
};

/** Notes, run by Ismou, with an update. */
const NOTES_INSTALLATION: Installation = {
  appId: 'notes',
  repositoryId: 'repository-1',
  name: 'Notes',
  version: '1.0.0',
  platform: '0.8.0',
  update: { version: '1.1.0', platform: '0.8.0', compatibility: 'compatible' },
  url: NOTES.url,
  state: 'running',
  error: null,
  enrolled: true,
  installedAt: '2026-12-02T10:00:00.000Z',
};

const READER = { ...MEMBER, permissions: [...MEMBER.permissions, 'admin:apps:read' as const] };

describe('AppsPage', () => {
  it('lists the enrolled apps, read-only without admin:apps:write', async () => {
    stubFetch({
      ...signedIn(READER),
      [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [CALENDAR, NOTES] }),
    });
    renderRoute(CORE_WEB_PATHS.apps);

    const calendar = await screen.findByRole('link', { name: 'Calendar' });
    expect(calendar.getAttribute('href')).toBe(CALENDAR.url);
    expect(screen.getByText(/calendar\.example\.com · enrolled/)).toBeDefined();
    // How many permissions it has and types it provides, each naming them on hover.
    expect(screen.getByText('2 permissions').getAttribute('title')).toBe(
      'View profile and View events',
    );
    expect(screen.getByText('1 permission').getAttribute('title')).toBe('View profile');
    expect(screen.getByText('Provides 1 type').closest('[title]')?.getAttribute('title')).toBe(
      'Events',
    );
    expect(screen.getByRole('link', { name: 'Open Calendar' }).getAttribute('href')).toBe(
      CALENDAR.url,
    );
    fireEvent.contextMenu(calendar);
    expect(await screen.findByRole('menuitem', { name: 'Open app' })).toBeDefined();
    expect(screen.queryByRole('menuitem', { name: 'Revoke' })).toBeNull();
  });

  it('shows the details of an app: permissions, entity types, what it provides', async () => {
    stubFetch({
      ...signedIn(READER),
      [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [CALENDAR] }),
    });
    renderRoute(CORE_WEB_PATHS.apps);

    fireEvent.contextMenu(await screen.findByRole('link', { name: 'Calendar' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'View details' }));

    const details = await screen.findByRole('dialog', { name: 'Application details' });
    const can = within(details).getByRole('region', { name: 'It can' });
    expect(within(can).getByRole('heading', { name: 'Events' })).toBeDefined();
    expect(within(can).getByText('View events')).toBeDefined();
    const types = within(details).getByRole('region', { name: 'Entity types' });
    expect(within(types).getByText('Event')).toBeDefined();
    expect(within(types).getByText('calendar.event')).toBeDefined();
    expect(within(types).getByText('version 1')).toBeDefined();
    const provides = within(details).getByRole('region', { name: 'It provides' });
    expect(within(provides).getByText('List events')).toBeDefined();
    // An operation the type leaves untranslated shows by its name.
    expect(within(provides).getByText('read')).toBeDefined();
  });

  it('shows the kinds an app supports, what it handles, and that it is not in the app switcher', async () => {
    stubFetch({
      ...signedIn(READER),
      [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [CALENDAR, OFFICE] }),
    });
    renderRoute(CORE_WEB_PATHS.apps);

    const office = await screen.findByRole('link', { name: 'Office' });
    expect(screen.getAllByText('Not in the app switcher')).toHaveLength(1);
    fireEvent.contextMenu(office);
    fireEvent.click(await screen.findByRole('menuitem', { name: 'View details' }));

    const details = await screen.findByRole('dialog', { name: 'Application details' });
    expect(within(details).getByText('Not in the app switcher')).toBeDefined();
    const kinds = within(details).getByRole('region', { name: 'It supports' });
    expect(within(kinds).getByRole('heading', { name: 'Files' })).toBeDefined();
    expect(within(kinds).getByText('Document')).toBeDefined();
    expect(within(kinds).getByText('Spreadsheet')).toBeDefined();
    // Only documents start from a template.
    expect(within(kinds).getAllByText('template')).toHaveLength(1);
    expect([...kinds.querySelectorAll('img')].map((icon) => icon.getAttribute('src'))).toEqual([
      'https://office.example.com/icons/document.svg',
      'https://office.example.com/icons/spreadsheet.svg',
    ]);
    const handles = within(details).getByRole('region', { name: 'It handles' });
    expect(within(handles).getByRole('heading', { name: 'Files' })).toBeDefined();
    expect(within(handles).getByText('Open with Office')).toBeDefined();
    expect(within(handles).getByText('Document')).toBeDefined();
    expect(within(handles).getByText('Spreadsheet')).toBeDefined();
    expect(within(handles).queryByText('template')).toBeNull();
    // Their icons are those of the kinds.
    const icons = [...handles.querySelectorAll('img')].map((icon) => icon.getAttribute('src'));
    expect(icons).toEqual([
      'https://office.example.com/icons/document.svg',
      'https://office.example.com/icons/spreadsheet.svg',
    ]);
  });

  it('shows the kinds an update would support or handle besides', async () => {
    const pending: EnrolledApp = {
      ...OFFICE,
      pendingUpdate: {
        ...OFFICE,
        kinds: {
          'drive.item': [
            ...(OFFICE.kinds['drive.item'] ?? []).map((supported) => ({
              ...supported,
              template: supported.template ?? '/templates/spreadsheet.xlsx',
            })),
            { kind: 'presentation', icon: '/icons/presentation.svg' },
          ],
        },
        handles: { 'drive.item': { ...OFFICE.handles['drive.item'], preview: ['document'] } },
        receivedAt: '2026-12-03T10:00:00.000Z',
      },
    };
    stubFetch({
      ...signedIn(ADMINISTRATOR),
      [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [pending] }),
    });
    renderRoute(CORE_WEB_PATHS.apps);

    fireEvent.contextMenu(await screen.findByRole('link', { name: 'Office' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Review the update' }));

    const dialog = await screen.findByRole('dialog', { name: 'Office asks for more' });
    // A new kind, and a kind given a template.
    const kinds = within(dialog).getByRole('region', { name: 'It would also support' });
    expect(within(kinds).getByText('presentation')).toBeDefined();
    expect(within(kinds).getByText('Spreadsheet')).toBeDefined();
    expect(within(kinds).queryByText('Document')).toBeNull();
    const handles = within(dialog).getByRole('region', { name: 'It would also handle' });
    expect(within(handles).getByText('Preview with Office')).toBeDefined();
    expect(within(handles).getByText('Document')).toBeDefined();
    expect(within(handles).queryByText('Open with Office')).toBeNull();
    expect(handles.querySelector('img')?.getAttribute('src')).toBe(
      'https://office.example.com/icons/document.svg',
    );
  });

  it('filters the apps with the search of the page, kept in the address', async () => {
    stubFetch({
      ...signedIn(ADMINISTRATOR),
      [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [CALENDAR, NOTES] }),
    });
    const router = renderRoute(CORE_WEB_PATHS.apps);
    expect(await screen.findByRole('link', { name: 'Notes' })).toBeDefined();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search applications' }), {
      target: { value: 'agenda' },
    });

    expect(screen.getByRole('link', { name: 'Calendar' })).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Notes' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Open Calendar' })).toBeDefined();
    expect(router.state.location.search).toBe('?q=agenda');
  });

  it('opens the details of the app the address names', async () => {
    stubFetch({
      ...signedIn(ADMINISTRATOR),
      [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [CALENDAR, NOTES] }),
    });
    const router = renderRoute(`${CORE_WEB_PATHS.apps}?app=notes`);

    const details = await screen.findByRole('dialog', { name: 'Application details' });
    expect(within(details).getByText(NOTES.url)).toBeDefined();

    fireEvent.keyDown(details, { key: 'Escape' });
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('shows a pending update, for an administrator to approve', async () => {
    const pending: EnrolledApp = {
      ...CALENDAR,
      pendingUpdate: {
        name: 'Calendar',
        description: null,
        url: CALENDAR.url,
        permissions: [...CALENDAR.permissions, 'calendar.event:write'],
        types: [EVENT_TYPE],
        provides: { 'calendar.event': { operations: ['list', 'read', 'create'] } },
        kinds: {},
        handles: {},
        listed: true,
        assistant: null,
        providers: {},
        receivedAt: '2026-12-03T10:00:00.000Z',
      },
    };
    const fetchMock = stubFetch({
      ...signedIn(ADMINISTRATOR),
      [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [pending] }),
      [`POST ${fillPath(CORE_WEB_API_PATHS.appPendingUpdate, { appId: 'calendar' })}`]: () =>
        Response.json({ ...CALENDAR, permissions: pending.pendingUpdate?.permissions }),
    });
    renderRoute(CORE_WEB_PATHS.apps);

    expect(await screen.findByText('Update to approve')).toBeDefined();
    fireEvent.contextMenu(screen.getByRole('link', { name: 'Calendar' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Review the update' }));
    const dialog = await screen.findByRole('dialog', { name: 'Calendar asks for more' });
    // Only what it adds: one permission, a newer type, one operation.
    const permissions = within(dialog).getByRole('region', { name: 'It would also be able to' });
    expect(within(permissions).getByText('Edit events')).toBeDefined();
    expect(within(permissions).queryByText('View events')).toBeNull();
    const types = within(dialog).getByRole('region', { name: 'New or newer entity types' });
    expect(within(types).getByText('version 2')).toBeDefined();
    const provides = within(dialog).getByRole('region', { name: 'It would also provide' });
    expect(within(provides).getByText('Create events')).toBeDefined();
    expect(within(provides).queryByText('List events')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));

    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true),
    );
  });

  it('revokes an app, deleting its files only when asked', async () => {
    const fetchMock = stubFetch({
      ...signedIn(ADMINISTRATOR),
      [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [CALENDAR] }),
      [`DELETE ${fillPath(CORE_WEB_API_PATHS.app, { appId: 'calendar' })}`]: () =>
        new Response(null, { status: 204 }),
    });
    renderRoute(CORE_WEB_PATHS.apps);

    fireEvent.contextMenu(await screen.findByRole('link', { name: 'Calendar' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Revoke' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Also delete its files' }));
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) => init?.method === 'DELETE' && String(url).endsWith('?deleteFiles=true'),
        ),
      ).toBe(true),
    );
  });

  it('is restricted to holders of admin:apps:read', async () => {
    const fetchMock = stubFetch(signedIn(MEMBER));
    renderRoute(CORE_WEB_PATHS.apps);

    expect(await screen.findByText('Only an administrator can view applications.')).toBeDefined();
    expect(fetchMock.mock.calls.some(([url]) => String(url) === CORE_WEB_API_PATHS.apps)).toBe(
      false,
    );
  });
});

describe('AppsPage, assistants', () => {
  /** An assistant: it reads entities of every type, and every app frames its embed. */
  const HELPER: EnrolledApp = {
    ...NOTES,
    id: 'helper',
    url: 'https://helper.example.com',
    name: 'Helper',
    permissions: ['account:read', '*:read'],
    assistant: { embed: '/embed' },
  };
  const OTHER_HELPER: EnrolledApp = {
    ...HELPER,
    id: 'other-helper',
    url: 'https://other-helper.example.com',
    name: 'Other helper',
  };

  it('marks each app offering itself as the assistant, and the one in use', async () => {
    stubFetch({
      ...signedIn(READER),
      [`GET ${CORE_WEB_API_PATHS.apps}`]: () =>
        Response.json({ apps: [NOTES, HELPER, OTHER_HELPER] }),
    });
    renderRoute(CORE_WEB_PATHS.apps);

    await screen.findByRole('link', { name: 'Helper' });
    expect(screen.getAllByTitle('Offers itself as the assistant in every app')).toHaveLength(2);
    expect(screen.getByText('Assistant in use')).toBeDefined();
    expect(screen.getByText('Assistant')).toBeDefined();
    // A permission on every type reads as one, named on hover.
    expect(screen.getAllByTitle(/See entities of every type/)).toHaveLength(2);
  });

  it('says in its details that it offers itself, and which page', async () => {
    stubFetch({
      ...signedIn(READER),
      [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [HELPER] }),
    });
    renderRoute(CORE_WEB_PATHS.apps);

    fireEvent.contextMenu(await screen.findByRole('link', { name: 'Helper' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'View details' }));

    const details = await screen.findByRole('dialog', { name: 'Application details' });
    expect(within(details).getByText('Offers itself as the assistant in every app')).toBeDefined();
    expect(within(details).getByText('/embed')).toBeDefined();
    const can = within(details).getByRole('region', { name: 'It can' });
    expect(within(can).getByRole('heading', { name: 'Every type' })).toBeDefined();
    expect(within(can).getByText('See entities of every type')).toBeDefined();
  });

  it('shows Ismou’s version first, and updates it once confirmed', async () => {
    const fetchMock = stubFetch({
      ...signedIn(ADMINISTRATOR),
      [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [NOTES] }),
      [`GET ${MARKETPLACE_API_PATHS.installations}`]: () => Response.json({ installations: [] }),
      [`GET ${CORE_UPDATE_API_PATHS.update}`]: () => Response.json(CORE),
      [`POST ${CORE_UPDATE_API_PATHS.update}`]: () =>
        Response.json(
          { ...CORE, update: { state: 'downloading', version: '0.12.0', error: null } },
          { status: 202 },
        ),
    });
    renderRoute(CORE_WEB_PATHS.apps);

    expect(await screen.findByText('Ismou 0.11.0')).toBeDefined();
    expect(screen.getByText('Version 0.12.0 is available.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Update to 0.12.0' }));
    const dialog = await screen.findByRole('dialog', { name: 'Update Ismou to 0.12.0?' });
    // The plan: what happens to the apps that don't run on the release as they are.
    expect(within(dialog).getByText('Some apps change with it')).toBeDefined();
    expect(
      within(dialog).getByText(
        'Notes pauses until it releases a version for this Ismou, then installs it by itself.',
      ),
    ).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Update to 0.12.0' }));

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) =>
            init?.method === 'POST' && String(url).endsWith(CORE_UPDATE_API_PATHS.update),
        ),
      ).toBe(true),
    );
    expect(await screen.findByText('Downloading version 0.12.0…')).toBeDefined();
    expect(screen.getByRole('progressbar', { name: 'Progress of the update' })).toBeDefined();
  });

  it('offers the apps’ updates, even one, and holds Ismou’s while an app updates', async () => {
    let installation = NOTES_INSTALLATION;
    const fetchMock = stubFetch({
      ...signedIn(ADMINISTRATOR),
      [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [NOTES] }),
      [`GET ${MARKETPLACE_API_PATHS.installations}`]: () =>
        Response.json({ installations: [installation] }),
      [`GET ${CORE_UPDATE_API_PATHS.update}`]: () => Response.json(CORE),
      'PUT /api/marketplace/installations/notes': () => {
        installation = { ...NOTES_INSTALLATION, state: 'installing' };
        return Response.json(installation, { status: 202 });
      },
    });
    renderRoute(CORE_WEB_PATHS.apps);

    expect(await screen.findByText('An update is available')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Update to 1.1.0' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) => init?.method === 'PUT' && String(url).endsWith('/installations/notes'),
        ),
      ).toBe(true),
    );
    const core = await screen.findByRole('button', { name: 'Update to 0.12.0' });
    await waitFor(() => expect(core.hasAttribute('disabled')).toBe(true));
  });
});

describe('the installed version and the check for updates', () => {
  it('names the version an app Ismou runs has, after its name', async () => {
    stubFetch({
      ...signedIn(READER),
      [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [NOTES] }),
      [`GET ${MARKETPLACE_API_PATHS.installations}`]: () =>
        Response.json({ installations: [{ ...NOTES_INSTALLATION, update: null }] }),
      [`GET ${CORE_UPDATE_API_PATHS.update}`]: () => Response.json(CORE),
    });
    renderRoute(CORE_WEB_PATHS.apps);

    await screen.findByRole('link', { name: 'Notes' });
    expect(screen.getByText('Version 1.0.0')).toBeDefined();
  });

  it('looks for the updates of Ismou and of its apps again, from the top bar', async () => {
    const fresh: string[] = [];
    const record = (url: URL) => {
      if (url.searchParams.get('fresh') === 'true') fresh.push(url.pathname);
    };
    stubFetch({
      ...signedIn(READER),
      [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [NOTES] }),
      [`GET ${MARKETPLACE_API_PATHS.installations}`]: ({ url }) => {
        record(url);
        return Response.json({ installations: [NOTES_INSTALLATION] });
      },
      [`GET ${CORE_UPDATE_API_PATHS.update}`]: ({ url }) => {
        record(url);
        return Response.json(CORE);
      },
    });
    renderRoute(CORE_WEB_PATHS.apps);

    fireEvent.click(await screen.findByRole('button', { name: 'Check for updates' }));

    await waitFor(() =>
      expect(fresh).toEqual([CORE_UPDATE_API_PATHS.update, MARKETPLACE_API_PATHS.installations]),
    );
    expect((await screen.findAllByText('Version 0.12.0 is available.')).length).toBeGreaterThan(0);
  });
});

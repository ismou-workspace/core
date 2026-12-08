import {
  ACTIVITY_LOG_API_PATHS,
  type ActivityEvent,
  type ActivityEventPage,
  CORE_WEB_API_PATHS,
} from '@ismou-workspace/core-contracts';
import { type StubbedRequest, stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { ADMINISTRATOR, MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const NOTES_ID = 'f1e2d3c4-b5a6-4978-8a6b-5c4d3e2f1a0b';

const SIGNED_IN: ActivityEvent = {
  id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
  occurredAt: '2026-12-02T10:00:00.000Z',
  level: 'info',
  action: 'account:signed-in',
  details: {},
  accountId: ADMINISTRATOR.account.id,
  account: ADMINISTRATOR.account,
  appId: null,
  app: null,
};

const FAILED: ActivityEvent = {
  ...SIGNED_IN,
  id: '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e',
  level: 'warn',
  action: 'account:sign-in-failed',
  details: { email: 'nobody@example.com' },
  accountId: null,
  account: null,
};

const CREATED: ActivityEvent = {
  ...SIGNED_IN,
  id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
  action: 'contacts:contact-created',
  details: { contactId: 'c-1' },
  accountId: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  account: null,
  appId: NOTES_ID,
  app: { id: NOTES_ID, name: 'Notes', iconUrl: 'https://notes.example.com/icon.svg' },
};

const REPORTED: ActivityEvent = {
  ...CREATED,
  id: '4d5e6f7a-8b9c-4d0e-9f2a-3b4c5d6e7f80',
  level: 'error',
  action: 'contacts:import-failed',
};

/** The core API of the Logs page; every activity request is kept to inspect its query. */
function stubLogsApi(pages: Record<string, ActivityEventPage>) {
  const requests: URLSearchParams[] = [];
  stubFetch({
    ...signedIn(ADMINISTRATOR),
    [`GET ${CORE_WEB_API_PATHS.accounts}`]: () =>
      Response.json({ accounts: [ADMINISTRATOR, MEMBER] }),
    [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [] }),
    [`GET ${ACTIVITY_LOG_API_PATHS.events}`]: ({ url }: StubbedRequest) => {
      requests.push(url.searchParams);
      const page = pages[url.searchParams.get('cursor') ?? ''] ?? { events: [], nextCursor: null };
      return Response.json(page);
    },
  });
  return { requests, last: () => requests.at(-1) ?? new URLSearchParams() };
}

describe('LogsPage', () => {
  it('lists the events: time, level, action, account and app', async () => {
    stubLogsApi({ '': { events: [SIGNED_IN, FAILED, CREATED, REPORTED], nextCursor: null } });
    renderRoute(CORE_WEB_PATHS.logs);

    expect(await screen.findByText('Signed in')).toBeDefined();
    const rows = screen.getAllByRole('button', { name: /, Dec/ });
    expect(rows).toHaveLength(4);

    expect(within(rows[0] as HTMLElement).getByText('Ada Lovelace')).toBeDefined();
    expect(within(rows[0] as HTMLElement).getByText('Ismou core')).toBeDefined();
    expect(within(rows[0] as HTMLElement).getByText('Info')).toBeDefined();
    expect(within(rows[1] as HTMLElement).getByText('Failed sign-in')).toBeDefined();
    expect(within(rows[1] as HTMLElement).getByText('Warning')).toBeDefined();
    expect(within(rows[1] as HTMLElement).getByText('No account')).toBeDefined();
    expect(within(rows[2] as HTMLElement).getByText('Created a contact')).toBeDefined();
    expect(within(rows[2] as HTMLElement).getByText('Deleted account')).toBeDefined();
    expect(within(rows[2] as HTMLElement).getByText('Notes')).toBeDefined();
    // Unknown actions are shown raw.
    expect(within(rows[3] as HTMLElement).getByText('contacts:import-failed')).toBeDefined();
    expect(within(rows[3] as HTMLElement).getByText('Error')).toBeDefined();
    // The time reads relative to now ("yesterday", "3 days ago"); its exact date is its title.
    expect(within(rows[0] as HTMLElement).getByTitle(/Dec 2, 2026/)).toBeDefined();
  });

  it('sends the filters of the URL', async () => {
    const api = stubLogsApi({});
    renderRoute(`${CORE_WEB_PATHS.logs}?level=warn&appId=core&action=account:signed-in`);

    expect(await screen.findByText('No matching activity')).toBeDefined();
    expect(Object.fromEntries(api.last())).toEqual({
      level: 'warn',
      appId: 'core',
      action: 'account:signed-in',
    });
    expect(screen.getByRole('button', { name: 'Filter by level' }).textContent).toContain(
      'Warnings and errors',
    );
  });

  it('keeps the period in the URL and asks for whole days', async () => {
    const api = stubLogsApi({ '': { events: [SIGNED_IN], nextCursor: null } });
    const router = renderRoute(CORE_WEB_PATHS.logs);
    await screen.findByText('Signed in');

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-01' } });

    await waitFor(() => expect(api.last().get('from')).not.toBeNull());
    expect(router.state.location.search).toBe('?from=2026-12-01');
    expect(new Date(api.last().get('from') ?? '').getTime()).toBe(
      new Date(2026, 11, 1, 0, 0, 0, 0).getTime(),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('opens an event with all its fields, and filters by its account', async () => {
    const api = stubLogsApi({ '': { events: [FAILED, SIGNED_IN], nextCursor: null } });
    const router = renderRoute(CORE_WEB_PATHS.logs);

    fireEvent.click(await screen.findByRole('button', { name: /^Failed sign-in, / }));
    const sheet = await screen.findByRole('dialog', { name: 'Failed sign-in' });
    expect(within(sheet).getByText('account:sign-in-failed')).toBeDefined();
    expect(sheet.querySelector('pre')?.textContent).toBe(
      JSON.stringify({ email: 'nobody@example.com' }, null, 2),
    );
    // No account to filter on.
    expect(
      within(sheet).queryByRole('button', { name: "Show only this account's activity" }),
    ).toBeNull();
    fireEvent.keyDown(sheet, { key: 'Escape' });

    fireEvent.click(await screen.findByRole('button', { name: /^Signed in, / }));
    const other = await screen.findByRole('dialog', { name: 'Signed in' });
    fireEvent.click(
      within(other).getByRole('button', { name: "Show only this account's activity" }),
    );

    await waitFor(() =>
      expect(router.state.location.search).toBe(`?accountId=${ADMINISTRATOR.account.id}`),
    );
    await waitFor(() => expect(api.last().get('accountId')).toBe(ADMINISTRATOR.account.id));
    expect(screen.getByRole('button', { name: 'Filter by user' }).textContent).toContain(
      'Ada Lovelace',
    );
  });

  it('loads older events with the cursor', async () => {
    const api = stubLogsApi({
      '': { events: [SIGNED_IN], nextCursor: 'older' },
      older: { events: [FAILED], nextCursor: null },
    });
    renderRoute(CORE_WEB_PATHS.logs);

    fireEvent.click(await screen.findByRole('button', { name: 'Load older activity' }));

    expect(await screen.findByText('Failed sign-in')).toBeDefined();
    expect(api.last().get('cursor')).toBe('older');
    expect(screen.getByText('Signed in')).toBeDefined();
    expect(screen.getByText(/2 events · beginning of the log/)).toBeDefined();
  });

  it('shows a plain empty state', async () => {
    stubLogsApi({});
    renderRoute(CORE_WEB_PATHS.logs);
    expect(await screen.findByText('No activity yet')).toBeDefined();
  });

  it('is restricted to holders of admin:logs:read, and hidden from their sidebar', async () => {
    const fetchMock = stubFetch(signedIn(MEMBER));
    renderRoute(CORE_WEB_PATHS.logs);

    expect(
      await screen.findByText('Only an administrator can view the activity logs.'),
    ).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Logs' })).toBeNull();
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).startsWith(ACTIVITY_LOG_API_PATHS.events)),
    ).toBe(false);
  });
});

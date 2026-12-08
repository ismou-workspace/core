import { CORE_WEB_API_PATHS, type EnrolledApp } from '@ismou-workspace/core-contracts';
import { type StubbedRequest, stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type AppSearchResult,
  CORE_SEARCH_PATH,
  type SearchResults,
} from '../../../../src/admin/api/search.api';
import { CORE_WEB_PATHS } from '../../../../src/app.paths';
import { ADMINISTRATOR, MEMBER, signedIn } from '../../../support/fixtures';
import { renderRoute } from '../../../support/render-route';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CALENDAR: AppSearchResult = {
  id: 'calendar',
  name: 'Calendar',
  url: 'https://calendar.example.com',
  listed: true,
  updatePending: true,
  version: '1.4.0',
};

const OFFICE: AppSearchResult = {
  id: 'office',
  name: 'Office',
  url: 'https://office.example.com',
  listed: false,
  updatePending: false,
  version: null,
};

const ENROLLED_CALENDAR: EnrolledApp = {
  id: 'calendar',
  url: CALENDAR.url,
  name: 'Calendar',
  description: null,
  permissions: ['account:read'],
  types: [],
  provides: {},
  iconUrl: 'https://calendar.example.com/.well-known/ismou/icon.svg',
  kinds: {},
  handles: {},
  listed: true,
  assistant: null,
  providers: {},
  enrolledAt: '2026-12-02T10:00:00.000Z',
  pendingUpdate: null,
};

/** What the core answers: every app and the accounts created last, or what matches `q`. */
function answer({ url }: StubbedRequest): Response {
  const query = url.searchParams.get('q') ?? '';
  const kind = url.searchParams.get('kind');
  const apps = query ? [CALENDAR].filter(() => 'calendar'.includes(query)) : [CALENDAR, OFFICE];
  const accounts = [MEMBER, ADMINISTRATOR];
  const results: SearchResults = {
    groups: [
      { kind: 'app' as const, total: apps.length, items: apps },
      { kind: 'account' as const, total: accounts.length + 10, items: accounts },
    ].filter((group) => !kind || group.kind === kind),
  };
  return Response.json(results);
}

function stubAdmin(current = ADMINISTRATOR) {
  const requests: URLSearchParams[] = [];
  stubFetch({
    ...signedIn(current),
    [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [ENROLLED_CALENDAR] }),
    [`GET ${CORE_WEB_API_PATHS.accounts}`]: () =>
      Response.json({ accounts: [ADMINISTRATOR, MEMBER] }),
    [`GET ${CORE_SEARCH_PATH}`]: (request) => {
      requests.push(request.url.searchParams);
      return answer(request);
    },
  });
  return requests;
}

/** Opens the palette from the sidebar, once the interface has loaded. */
async function openPalette() {
  fireEvent.click(await screen.findByRole('button', { name: 'Search in Admin' }));
  return screen.findByRole('combobox', { name: 'Search in Admin' });
}

function optionTexts(group: HTMLElement) {
  return within(group)
    .getAllByRole('option')
    .map((option) => option.textContent);
}

describe('the search across Admin', () => {
  it('is offered to the accounts reading the apps or the accounts only', async () => {
    stubFetch(signedIn(MEMBER));
    renderRoute(CORE_WEB_PATHS.admin);

    expect(
      await screen.findByText('Only an administrator can administer this platform.'),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Search in Admin' })).toBeNull();
  });

  it('opens on Ctrl K with every app, then the users created last', async () => {
    const requests = stubAdmin();
    renderRoute(CORE_WEB_PATHS.accounts);
    await screen.findByText('Alan Turing');

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });

    const apps = await screen.findByRole('group', { name: 'Applications' });
    expect(optionTexts(apps)).toEqual([
      'CalendarUpdate to approvecalendar.example.com · Version 1.4.0',
      'Officeoffice.example.com · Not in the app switcher',
    ]);
    const recent = screen.getByRole('group', { name: 'Recent users' });
    expect(optionTexts(recent)).toEqual([
      'Alan Turingalan@example.com',
      'Ada LovelaceYouada@example.com · Administrator',
    ]);
    expect(requests.map((params) => params.toString())).toEqual(['']);
  });

  it('searches once typing settles, narrows to one kind and counts each', async () => {
    const requests = stubAdmin();
    const router = renderRoute(CORE_WEB_PATHS.accounts);

    fireEvent.change(await openPalette(), { target: { value: 'cal' } });

    await waitFor(() => expect(requests.map((params) => params.get('q'))).toEqual([null, 'cal']));
    const chips = await screen.findByRole('group', { name: 'Show results of' });
    await waitFor(() =>
      expect(within(chips).getByRole('button', { name: /^Users/ }).textContent).toBe('Users12'),
    );
    expect(within(chips).getByRole('button', { name: /^Applications/ }).textContent).toBe(
      'Applications1',
    );
    expect(screen.getByRole('group', { name: 'Users' })).toBeDefined();

    fireEvent.click(within(chips).getByRole('button', { name: /^Users/ }));

    await waitFor(() => expect(requests.at(-1)?.toString()).toBe('q=cal&kind=account'));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Applications' })).toBeNull());
    // The users' list takes the query: every result is there.
    fireEvent.click(screen.getByRole('option', { name: /See all results/ }));
    await waitFor(() =>
      expect(screen.queryByRole('combobox', { name: 'Search in Admin' })).toBeNull(),
    );
    expect(router.state.location.search).toBe('?q=cal');
  });

  it('opens an app’s details on the Applications page', async () => {
    stubAdmin();
    const router = renderRoute(CORE_WEB_PATHS.accounts);

    await openPalette();
    const apps = await screen.findByRole('group', { name: 'Applications' });
    fireEvent.click(within(apps).getAllByRole('option')[0] as HTMLElement);

    const details = await screen.findByRole('dialog', { name: 'Application details' });
    expect(within(details).getByText(CALENDAR.url)).toBeDefined();
    expect(router.state.location.pathname).toBe(CORE_WEB_PATHS.apps);
    expect(router.state.location.search).toBe('?app=calendar');
  });

  it('opens a user in the list of users, filtered to them', async () => {
    stubAdmin();
    const router = renderRoute(CORE_WEB_PATHS.apps);

    await openPalette();
    const recent = await screen.findByRole('group', { name: 'Recent users' });
    fireEvent.click(within(recent).getAllByRole('option')[0] as HTMLElement);

    await waitFor(() => expect(router.state.location.pathname).toBe(CORE_WEB_PATHS.accounts));
    expect(router.state.location.search).toBe('?q=alan%40example.com');
    expect(await screen.findByText('1 of 2 users')).toBeDefined();
    expect(
      (screen.getByRole('searchbox', { name: 'Search users' }) as HTMLInputElement).value,
    ).toBe('alan@example.com');
  });
});

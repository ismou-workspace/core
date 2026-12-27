import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { ADMINISTRATOR, MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function brandCell(): HTMLElement {
  const cell = document.querySelector<HTMLElement>('[data-slot="app-frame-brand"]');
  if (!cell) throw new Error('No brand cell.');
  return cell;
}

describe('CoreFrame', () => {
  it('opens Artemis at the root: its name, pink, its settings', async () => {
    stubFetch(signedIn(MEMBER));
    const router = renderRoute(CORE_WEB_PATHS.home);

    await waitFor(() => expect(brandCell().textContent).toBe('Artemis'));
    expect(router.state.location.pathname).toBe('/');
    expect(document.documentElement.dataset.primary).toBe('pink');
    expect(screen.getByRole('link', { name: 'Settings' }).getAttribute('href')).toBe('/settings');
  });

  it('brands the Account interface: name, blue, its own sidebar', async () => {
    stubFetch(signedIn(ADMINISTRATOR));
    renderRoute(CORE_WEB_PATHS.security);

    expect(await screen.findByRole('heading', { name: 'Security' })).toBeDefined();
    expect(brandCell().textContent).toBe('Account');
    expect(document.documentElement.dataset.primary).toBe('blue');
    expect(screen.getByRole('link', { name: 'Security' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(screen.getByRole('link', { name: 'Delete account' })).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Users' })).toBeNull();
    // Account searches nothing.
    expect(document.querySelector('[data-slot="search-palette-trigger"]')).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('opens the app switcher from the interface’s name, and holds the account', async () => {
    stubFetch(signedIn(ADMINISTRATOR));
    renderRoute(CORE_WEB_PATHS.profile);
    expect(await screen.findByRole('heading', { name: 'Profile' })).toBeDefined();

    const switcher = await within(brandCell()).findByRole('button', {
      name: 'Account, switch app',
    });
    expect(switcher.textContent).toBe('Account');
    expect(document.querySelector('[data-slot="app-frame-account"]')?.textContent).toContain(
      'ada@example.com',
    );
  });

  it('brands the Admin interface: name, blue, administration pages', async () => {
    stubFetch({
      ...signedIn(ADMINISTRATOR),
      [`GET ${CORE_WEB_API_PATHS.accounts}`]: () =>
        Response.json({ accounts: [ADMINISTRATOR, MEMBER] }),
    });
    renderRoute(CORE_WEB_PATHS.accounts);

    expect(await screen.findByText('Alan Turing')).toBeDefined();
    expect(brandCell().textContent).toBe('Admin');
    expect(document.documentElement.dataset.primary).toBe('blue');
    expect(screen.getByRole('link', { name: 'Users' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Applications' })).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Profile' })).toBeNull();
  });

  it('opens the first administration page the account may see', async () => {
    stubFetch({
      ...signedIn({ ...MEMBER, permissions: ['admin:apps:read'] }),
      [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [] }),
    });
    const router = renderRoute(CORE_WEB_PATHS.admin);

    expect(await screen.findByText('No applications yet')).toBeDefined();
    expect(router.state.location.pathname).toBe(CORE_WEB_PATHS.apps);
    expect(screen.queryByRole('link', { name: 'Users' })).toBeNull();
  });

  it('tells an account without any admin permission that administration is restricted', async () => {
    stubFetch(signedIn(MEMBER));
    renderRoute(CORE_WEB_PATHS.admin);

    expect(
      await screen.findByText('Only an administrator can administer this platform.'),
    ).toBeDefined();
  });

  it('filters the users with the search of the page', async () => {
    stubFetch({
      ...signedIn(ADMINISTRATOR),
      [`GET ${CORE_WEB_API_PATHS.accounts}`]: () =>
        Response.json({ accounts: [ADMINISTRATOR, MEMBER] }),
    });
    const router = renderRoute(CORE_WEB_PATHS.accounts);
    expect(await screen.findByText('Alan Turing')).toBeDefined();

    const search = screen.getByRole('searchbox', { name: 'Search users' });
    fireEvent.change(search, { target: { value: 'alan@' } });

    // The list, not the account at the bottom of the sidebar.
    const list = () => within(screen.getByRole('main'));
    expect(list().queryByText('Ada Lovelace')).toBeNull();
    expect(screen.getByText('Alan Turing')).toBeDefined();
    expect(screen.getByText('1 of 2 users')).toBeDefined();
    expect(router.state.location.search).toBe('?q=alan%40');

    fireEvent.change(search, { target: { value: 'grace' } });
    const noResults = screen
      .getByText('No users match “grace”')
      .closest('[data-slot="empty-state"]');
    if (!(noResults instanceof HTMLElement)) throw new Error('No empty state.');

    fireEvent.click(within(noResults).getByRole('button', { name: 'Clear search' }));
    await waitFor(() => expect(list().getByText('Ada Lovelace')).toBeDefined());
    expect((search as HTMLInputElement).value).toBe('');
  });
});

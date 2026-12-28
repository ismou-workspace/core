import { CORE_SETTINGS_PATHS } from '@ismou-workspace/contracts';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMINISTRATOR, MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';
import { json, MAIL, page } from '../../support/settings';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const bridge = (id: string, name: string, account: unknown) => ({
  ...MAIL,
  id,
  name,
  place: 'sources',
  scopes: { account },
});
const ready = (summary: string, entries: unknown[], extra: object = {}) => ({
  state: 'ready',
  overview: { summary, entries, ...extra },
});
const entry = (label: string, keyword: string, more: object = {}) => ({
  label,
  keywords: [keyword],
  page: 'main',
  ...more,
});

function show(apps: unknown[], current = MEMBER) {
  stubFetch({
    ...signedIn(current),
    [`GET ${CORE_SETTINGS_PATHS.index}`]: () => json({ apps }),
    'GET /api/settings/core/account/pages/storage': () =>
      json(page({ block: 'meter', label: 'Space', value: 1, max: 2, text: '1 GB of 2 GB used' })),
  });
  return renderRoute('/settings/sources');
}

const link = (name: RegExp) => screen.getByRole('link', { name });

describe('the sources page', () => {
  it('rows the server, then each source, a bridge with two connections twice', async () => {
    const router = show([
      bridge(
        'dav',
        'Other servers',
        ready('2 connected', [
          entry('Nextcloud', 'source', { page: 'connection', of: 'a' }),
          entry('iCloud', 'source', { page: 'connection', of: 'b' }),
          entry('Another server', 'source-add'),
        ]),
      ),
      {
        ...MAIL,
        scopes: {
          account: ready('mia@example.com', [entry('Home mailbox', 'source')], {
            attention: { tone: 'danger', label: 'Password refused' },
          }),
        },
      },
    ]);
    expect(await screen.findByText('1 GB of 2 GB used')).toBeDefined();
    expect(link(/On your server/).getAttribute('href')).toBe('/settings/sources/storage');
    expect(link(/Nextcloud/).getAttribute('href')).toBe('/settings/sources/dav/connection?of=a');
    expect(link(/iCloud/).getAttribute('href')).toBe('/settings/sources/dav/connection?of=b');
    expect(screen.queryByText('2 connected')).toBeNull();
    expect(screen.getByText('mia@example.com')).toBeDefined();
    expect(screen.getByText('Password refused')).toBeDefined();
    expect(screen.queryByRole('link', { name: /Other servers/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Connect an account' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('link', { name: /Another server/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/sources/dav'));
  });

  it('keeps a row for a bridge that does not answer', async () => {
    show([bridge('google', 'Google', { state: 'unreachable' })]);
    expect((await screen.findByRole('link', { name: /Google/ })).textContent).toContain(
      'Not responding',
    );
  });

  it('rows a bridge never opened, leading to what opens it', async () => {
    const router = show([bridge('dav', 'Other servers', { state: 'not-allowed' })]);
    const row = await screen.findByRole('link', { name: /Other servers/ });
    expect(row.textContent).toContain('Not connected');
    expect(screen.queryByText('Add Google or another service from the app store.')).toBeNull();

    fireEvent.click(row);
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/sources/dav'));
    expect(await screen.findByText('Open Other servers first')).toBeDefined();
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    fireEvent.click(screen.getByRole('button', { name: 'Open Other servers' }));
    expect(assign).toHaveBeenCalledWith('/api/apps/dav/sign-in');
  });

  it('points to the store when there is none, for who may add apps', async () => {
    show([], ADMINISTRATOR);
    expect(
      await screen.findByText('Add Google or another service from the app store.'),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Open the app store' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Connect an account' })).toBeNull();
  });

  it('gives no link to the store to anyone else', async () => {
    show([]);
    await screen.findByText('Add Google or another service from the app store.');
    expect(screen.queryByRole('button', { name: 'Open the app store' })).toBeNull();
  });
});

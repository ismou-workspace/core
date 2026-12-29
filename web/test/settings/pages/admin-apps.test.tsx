import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { app, corePage, holding, json, settingsIndex, showAdmin } from '../../support/admin';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const APPS = { title: 'Apps', blocks: [] };
const WRITER = holding('admin:apps:read', 'admin:apps:write');

const manifest = {
  id: 'garden',
  name: 'Garden',
  url: 'http://garden.test',
  permissions: ['account:read'],
  types: [],
  provides: {},
  accountData: [],
  jwks: {
    keys: [{ kty: 'EC', crv: 'P-256', x: 'x', y: 'y', alg: 'ES256', use: 'sig', kid: '1' }],
  },
};

const base = (installations: unknown[] = []) => ({
  ...settingsIndex(),
  [`GET ${corePage('apps')}`]: () => json(APPS),
  'GET /api/apps': () => json({ apps: [app()] }),
  'GET /api/marketplace/installations': () => json({ installations }),
});

describe('the apps page', () => {
  it('reviews the address of `?enroll=`, warns, then adds it', async () => {
    const asked: unknown[] = [];
    const { router } = showAdmin('/settings/admin/apps?enroll=http://garden.test', WRITER, {
      ...base(),
      'POST /api/enrollment-reviews': ({ init }) => {
        asked.push(JSON.parse(String(init?.body)));
        return json({ manifest, warnings: ['insecure_transport', 'asks_settings'] });
      },
      'POST /api/apps': () => json(app({ id: 'garden', name: 'Garden' }), { status: 201 }),
    });

    expect(await screen.findByText("It isn't encrypted")).toBeTruthy();
    expect(screen.getByText('It adds pages to Settings')).toBeTruthy();
    expect(asked).toEqual([{ url: 'http://garden.test' }]);

    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Garden added')).toBeTruthy();
    expect(router.state.location.search).toBe('');
  });

  it('says a pasted text is no manifest, and an address is wrong', async () => {
    showAdmin('/settings/admin/apps', WRITER, base());
    fireEvent.click(await screen.findByRole('button', { name: /^Add an app hosted elsewhere/ }));
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: 'nonsense' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(await screen.findByText('Enter an address starting with https://')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Paste its manifest instead' }));
    fireEvent.change(screen.getByLabelText('Manifest'), { target: { value: '{}' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(await screen.findByText("This isn't a valid manifest.")).toBeTruthy();
  });

  it('updates every app that can be, from the notice', async () => {
    const run = vi.fn(() => json({ message: 'The apps are updating' }));
    showAdmin('/settings/admin/apps', WRITER, {
      ...base(),
      [`GET ${corePage('apps')}`]: () =>
        json({
          title: 'Apps',
          blocks: [
            {
              block: 'notice',
              tone: 'info',
              title: '1 update available',
              text: 'Each app restarts in a few seconds.',
              action: { id: 'update-all', label: 'Update all' },
            },
          ],
        }),
      'POST /api/settings/core/administration/actions/update-all': run,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Update all' }));
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
  });

  it('offers no way to add to who only views', async () => {
    showAdmin('/settings/admin/apps', holding('admin:apps:read'), base());
    expect(await screen.findByRole('heading', { name: 'Apps' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^App store/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Add an app hosted elsewhere/ })).toBeNull();
  });
});

describe('the update review', () => {
  const pending = app({
    url: 'https://post.home.test',
    permissions: ['account:read', 'directory:read'],
    opens: { mailto: '/compose' },
  });

  const review = (routes = {}) =>
    showAdmin('/settings/admin/apps/mail?review', WRITER, {
      ...settingsIndex(),
      [`GET ${corePage('app')}`]: () => json({ title: 'Mail', blocks: [] }),
      'GET /api/apps': () =>
        json({
          apps: [app({ pendingUpdate: { ...pending, receivedAt: '2026-12-02T10:00:00.000Z' } })],
        }),
      'GET /api/marketplace/installations': () => json({ installations: [] }),
      ...routes,
    });

  it('shows what changes and applies it once accepted', async () => {
    const approve = vi.fn(() => json(app()));
    const { router } = review({ 'POST /api/apps/mail/pending-update': approve });
    expect(await screen.findByText('https://post.home.test')).toBeTruthy();
    expect(screen.getByText('mailto')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('Mail updated')).toBeTruthy();
    expect(approve).toHaveBeenCalled();
    expect(router.state.location.search).toBe('');
  });

  it('declines it', async () => {
    const decline = vi.fn(() => new Response(null, { status: 204 }));
    review({ 'DELETE /api/apps/mail/pending-update': decline });
    fireEvent.click(await screen.findByRole('button', { name: 'Decline' }));
    expect(await screen.findByText('Update declined')).toBeTruthy();
    expect(decline).toHaveBeenCalled();
  });
});

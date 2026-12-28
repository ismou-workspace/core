import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { holding, installation, json, settingsIndex, showAdmin } from '../../support/admin';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const offer = (id: string, name: string) => ({
  format: 1,
  id,
  name,
  description: `${name} for the house`,
  version: '1.0.0',
  platform: '1.0.0',
  runtime: 1,
  bundle: { url: 'https://apps.test/app.tar.gz', sha256: 'a'.repeat(64) },
});

const repository = (id: string, listing: unknown) => ({
  id,
  url: `https://apps.test/${id}`,
  addedAt: '2026-12-01T10:00:00.000Z',
  builtIn: false,
  listing,
});

const available = (id: string, name: string, compatibility = 'compatible') =>
  repository(id, { status: 'available', package: offer(id, name), iconUrl: null, compatibility });

const store = (repositories: unknown[], installations: unknown[] = [], routes = {}) =>
  showAdmin('/settings/admin/store', holding('admin:apps:read', 'admin:apps:write'), {
    ...settingsIndex(),
    'GET /api/marketplace/repositories': () => json({ repositories }),
    'GET /api/marketplace/installations': () => json({ installations }),
    ...routes,
  });

describe('the store', () => {
  it('lists what is offered and installed, and what can’t be read or run', async () => {
    store(
      [
        available('mail', 'Mail'),
        available('garden', 'Garden'),
        available('future', 'Future', 'core-outdated'),
        repository('broken', { status: 'unavailable', reason: 'Not found.' }),
      ],
      [installation()],
    );
    expect(await screen.findByText("Couldn't read this repository: Not found.")).toBeTruthy();
    expect(screen.getByText('Not compatible')).toBeTruthy();
    expect(screen.getByText(/It needs a newer Ismou\./)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Install' })).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Installed' })).toBeTruthy();
  });

  it('installs, and says it is installing', async () => {
    let installing = false;
    const install = vi.fn(() => {
      installing = true;
      return json(installation({ appId: 'garden', state: 'installing' }), { status: 202 });
    });
    store([available('garden', 'Garden')], [], {
      'GET /api/marketplace/installations': () =>
        json({
          installations: installing ? [installation({ appId: 'garden', state: 'installing' })] : [],
        }),
      'POST /api/marketplace/installations': install,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Install' }));
    expect(await screen.findByText('Installing…')).toBeTruthy();
    expect(install).toHaveBeenCalled();
  });

  it('adds a repository, and says why one is refused', async () => {
    store([], [], {
      'POST /api/marketplace/repositories': () =>
        json({ error: { message: 'Not a repository.' } }, { status: 422 }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Add a repository' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Address'), { target: { value: 'x' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Not a repository.')).toBeTruthy();
  });

  it('is not for who views no apps', async () => {
    showAdmin('/settings/admin/store', holding('admin:logs:read'), settingsIndex());
    expect(await screen.findByText("You don't have access")).toBeTruthy();
  });
});

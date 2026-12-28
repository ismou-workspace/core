import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { coreStatus, holding, json, settingsIndex, showAdmin } from '../../support/admin';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const release = {
  status: 'available',
  version: '1.1.0',
  notes: 'https://ismou.test/notes',
  highlights: { en: ['Search is faster'] },
  apps: [
    { appId: 'office', name: 'Office', updatesTo: '1.1.0' },
    { appId: 'garden', name: 'Garden', updatesTo: null },
  ],
};

const ismou = (status: () => unknown, routes = {}) =>
  showAdmin('/settings/admin/ismou', holding('admin:apps:read', 'admin:apps:write'), {
    ...settingsIndex(),
    'GET /api/core/update': () => json(status()),
    ...routes,
  });

describe('the Ismou page', () => {
  it('asks before updating, then follows the steps', async () => {
    let state = 'idle';
    const status = () =>
      coreStatus({
        release,
        update: { state, version: state === 'idle' ? null : '1.1.0', error: null },
      });
    ismou(status, {
      'POST /api/core/update': () => {
        state = 'installing';
        return json(status(), { status: 202 });
      },
    });
    expect(await screen.findByText('1.1.0 is available')).toBeTruthy();
    expect(screen.getByText('Search is faster')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Update' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Office will update too')).toBeTruthy();
    expect(
      within(dialog).getByText('Garden will stop until it has a compatible version'),
    ).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Update' }));

    const step = await screen.findByText('Install');
    expect(step.closest('li')?.getAttribute('aria-current')).toBe('step');
    expect(screen.getByText('You can close this page. The update will continue.')).toBeTruthy();
  });

  it('says an update went back, and links to the log', async () => {
    ismou(() =>
      coreStatus({
        lastUpdate: {
          from: '1.0.0',
          to: '1.1.0',
          outcome: 'rolled-back',
          error: 'It exited.',
          at: '2026-12-20T10:00:00.000Z',
        },
      }),
    );
    expect(await screen.findByText("1.1.0 didn't start")).toBeTruthy();
    expect(screen.getByText('Ismou went back to 1.0.0 and restored its data.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'View log' })).toBeTruthy();
  });

  it('offers no update to an image that can’t', async () => {
    ismou(() => coreStatus({ release, updatable: false, reason: 'Started by hand.' }));
    expect(await screen.findByText("This Ismou can't update itself")).toBeTruthy();
    expect(screen.getByText('Started by hand.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
  });
});

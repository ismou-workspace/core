import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { holding, json, settingsIndex, showAdmin } from '../../support/admin';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ADA = {
  id: '0b5f1a8e-3c4d-4e6f-8a9b-1c2d3e4f5a6b',
  email: 'ada@example.com',
  name: 'Ada Lovelace',
  avatar: { kind: 'generated', seed: '7d9e2c41-5b3a-4f8e-9c1d-2a3b4c5d6e7f' },
};

const event = (over: Record<string, unknown> = {}) => ({
  id: crypto.randomUUID(),
  occurredAt: new Date().toISOString(),
  level: 'info',
  action: 'account:signed-in',
  details: {},
  accountId: ADA.id,
  account: ADA,
  appId: null,
  app: null,
  viaAppId: null,
  via: null,
  ...over,
});

function log(path: string, events: unknown[] = [event()], rights = holding('admin:logs:read')) {
  const asked: URLSearchParams[] = [];
  const shown = showAdmin(path, rights, {
    ...settingsIndex(),
    'GET /api/activity-events': ({ url }) => {
      asked.push(url.searchParams);
      return json({ events, nextCursor: null });
    },
  });
  return { ...shown, asked };
}

const menu = async (label: string) =>
  fireEvent.keyDown(await screen.findByRole('button', { name: label }), { key: 'Enter' });

describe('the activity log', () => {
  it('asks for what the address says, and writes what is picked there', async () => {
    const { asked, router } = log('/settings/admin/activity?level=warn&app=core');
    expect(await screen.findByRole('button', { name: 'Warnings and errors' })).toBeTruthy();
    await waitFor(() => expect(asked.some((query) => query.get('level') === 'warn')).toBe(true));
    expect(asked.some((query) => query.get('appId') === 'core')).toBe(true);

    await menu('Warnings and errors');
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Errors' }));
    await waitFor(() => expect(router.state.location.search).toContain('level=error'));
    await waitFor(() => expect(asked.some((query) => query.get('level') === 'error')).toBe(true));

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('says who and where, through Artemis, and what is gone', async () => {
    log('/settings/admin/activity', [
      event({
        via: { id: 'artemis', name: 'Artemis', iconUrl: 'http://core.test/a.svg' },
        viaAppId: 'artemis',
      }),
      event({ account: null, appId: 'gone', level: 'error' }),
    ]);
    expect(await screen.findByText(/^Ada Lovelace, through Artemis\./)).toBeTruthy();
    expect(screen.getByText(/^Deleted account\. /)).toBeTruthy();
    expect(screen.getByText(/^Removed app, /)).toBeTruthy();
    expect(screen.getByText('Error')).toBeTruthy();
    expect(
      screen.getByText("You've reached the start of the log. Activity is kept for 90 days."),
    ).toBeTruthy();
  });

  it('shows an event, and only its person', async () => {
    const { router } = log('/settings/admin/activity');
    fireEvent.click(await screen.findByRole('button', { name: /Signed in/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Who')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'This person' }));
    await waitFor(() => expect(router.state.location.search).toBe(`?account=${ADA.id}`));
  });

  it('refuses a range ending before it starts, or older than the log', async () => {
    log('/settings/admin/activity?from=2020-01-02&to=2020-01-01', []);
    expect(await screen.findByText('Nothing matches these filters')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('button', { name: /Jan/ }), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Custom range' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByText('The end must be after the start.')).toBeTruthy();
    expect(screen.getByText(/^Choose a date from .* onwards\.$/)).toBeTruthy();
  });

  it('says an empty log, and refuses who has no right', async () => {
    log('/settings/admin/activity', []);
    expect(await screen.findByText('No activity yet')).toBeTruthy();
    cleanup();
    vi.unstubAllGlobals();
    log('/settings/admin/activity', [], holding());
    expect(await screen.findByText("You can't view activity")).toBeTruthy();
  });
});

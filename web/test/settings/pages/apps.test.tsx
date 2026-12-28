import { CORE_SETTINGS_PATHS } from '@ismou-workspace/contracts';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';
import { failure, json, MAIL } from '../../support/settings';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const app = (id: string, name: string, account: unknown, place = 'apps') => ({
  ...MAIL,
  id,
  name,
  place,
  scopes: account ? { account } : {},
});
const ready = (summary: string, extra: object = {}) => ({
  state: 'ready',
  overview: { summary, entries: [], ...extra },
});

function show(apps: unknown[] | Response, path = '/settings/apps') {
  stubFetch({
    ...signedIn(MEMBER),
    [`GET ${CORE_SETTINGS_PATHS.index}`]: () => (apps instanceof Response ? apps : json({ apps })),
  });
  return renderRoute(path);
}

const cards = () => screen.getAllByRole('link').filter((link) => link.closest('li'));

describe('the apps page', () => {
  it('cards each app with how it stands, Artemis first', async () => {
    const router = show([
      app(
        'mail',
        'Mail',
        ready('2 mailboxes', { attention: { tone: 'danger', label: 'Refused' } }),
      ),
      app('drive', 'Drive', { state: 'unreachable' }),
      app('notes', 'Notes', { state: 'not-allowed' }),
      app('google', 'Google', ready(''), 'sources'),
      app('pass', 'Pass', undefined),
      app('artemis', 'Artemis', ready('Ready')),
    ]);
    await screen.findByText('2 mailboxes');
    expect(cards().map((card) => card.getAttribute('href'))).toEqual([
      '/settings/apps/artemis',
      '/settings/apps/mail',
      '/settings/apps/drive',
      '/settings/apps/notes',
    ]);
    expect(screen.getByText('Not responding')).toBeDefined();
    expect(screen.getByText('Open it once to see its settings')).toBeDefined();
    expect(screen.getByText('Refused')).toBeDefined();

    fireEvent.click(cards()[1] as HTMLElement);
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/apps/mail'));
  });

  it('says when there is no app', async () => {
    show([]);
    expect(await screen.findByText('No app yet')).toBeDefined();
    expect(screen.getByText('An administrator can add some.')).toBeDefined();
  });

  it('says which kind of link nothing opens', async () => {
    show([], '/settings/apps?unopened=mailto');
    expect(await screen.findByText('No app here opens this kind of link (mailto).')).toBeDefined();
  });

  it('says when the list could not be read', async () => {
    show(failure(500, 'Broken'));
    expect(await screen.findByText('Something went wrong')).toBeDefined();
  });
});

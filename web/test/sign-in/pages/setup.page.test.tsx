import { CORE_SETTINGS_PATHS, fillPath } from '@ismou-workspace/contracts';
import { MARKETPLACE_API_PATHS } from '@ismou-workspace/core-contracts';
import { type StubbedRoutes, stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { ADMINISTRATOR, MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';
import { press, type } from '../../support/sign-in';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ARTEMIS = { appId: 'artemis', scope: 'administration' };
const PAGE = fillPath(CORE_SETTINGS_PATHS.page, { ...ARTEMIS, page: 'main' });
const ADD = fillPath(CORE_SETTINGS_PATHS.action, { ...ARTEMIS, action: 'add-provider' });

const form = (title: string) => ({
  title,
  submit: 'Save',
  blocks: [
    {
      block: 'section',
      fields: [{ kind: 'secret', id: 'key', label: 'Key', set: false, required: true }],
    },
  ],
});

const artemisPage = {
  [`GET ${PAGE}`]: () =>
    Response.json({
      title: 'Artemis',
      blocks: [
        {
          block: 'list',
          id: 'providers',
          items: [],
          actions: [
            {
              id: 'add-provider',
              label: 'Add a provider',
              pick: [{ id: 'mistral', title: 'Mistral', form: form('Mistral') }],
            },
          ],
        },
      ],
    }),
};

const aPackage = (id: string, name: string, builtIn = true) => ({
  id: `repository-${id}`,
  url: `https://github.com/ismou-workspace/${id}`,
  addedAt: '2026-12-01T00:00:00.000Z',
  builtIn,
  listing: {
    status: 'available',
    iconUrl: null,
    compatibility: 'compatible',
    package: {
      id,
      name,
      version: '1.0.0',
      format: 1,
      platform: '1.0.0',
      runtime: 1,
      bundle: { url: 'bundle.tar.gz', sha256: 'a'.repeat(64) },
    },
  },
});

const marketplace: StubbedRoutes = {
  [`GET ${MARKETPLACE_API_PATHS.repositories}`]: () =>
    Response.json({
      repositories: [
        aPackage('drive', 'Drive'),
        aPackage('mail', 'Mail'),
        aPackage('office', 'Office'),
        aPackage('google', 'Google'),
        aPackage('mine', 'Someone’s app', false),
      ],
    }),
  [`GET ${MARKETPLACE_API_PATHS.installations}`]: () => Response.json({ installations: [] }),
};

describe('setup', () => {
  it('keeps the key the provider takes, then chooses apps', async () => {
    const fetchMock = stubFetch({
      ...signedIn(ADMINISTRATOR),
      ...artemisPage,
      ...marketplace,
      [`POST ${ADD}`]: () => Response.json({ message: 'Saved' }),
    });
    const router = renderRoute(CORE_WEB_PATHS.setupArtemis);
    await screen.findByText('Set up Artemis');

    press('Continue');
    expect(screen.getByText('Paste your API key, or choose “Set up later”')).toBeDefined();

    type('API key', 'sk-secret');
    press('Continue');

    await waitFor(() => expect(router.state.location.pathname).toBe(CORE_WEB_PATHS.setupApps));
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      pick: 'mistral',
      input: { key: 'sk-secret' },
    });
  });

  it('shows a refused key under its field', async () => {
    stubFetch({
      ...signedIn(ADMINISTRATOR),
      ...artemisPage,
      [`POST ${ADD}`]: () =>
        Response.json(
          { error: { message: 'Refused', fields: { key: 'The provider refused this key.' } } },
          { status: 422 },
        ),
    });
    renderRoute(CORE_WEB_PATHS.setupArtemis);
    await screen.findByText('Set up Artemis');

    type('API key', 'nope');
    press('Continue');

    expect(await screen.findByText('The provider refused this key.')).toBeDefined();
  });

  it('can be left for later', async () => {
    stubFetch({ ...signedIn(ADMINISTRATOR), ...artemisPage, ...marketplace });
    const router = renderRoute(CORE_WEB_PATHS.setupArtemis);
    await screen.findByText('Set up Artemis');

    press('Set up later');

    await waitFor(() => expect(router.state.location.pathname).toBe(CORE_WEB_PATHS.setupApps));
  });

  it('ticks Ismou’s apps but bridges and Office, asks for each and goes home', async () => {
    const asked: string[] = [];
    stubFetch({
      ...signedIn(ADMINISTRATOR),
      ...marketplace,
      [`POST ${MARKETPLACE_API_PATHS.installations}`]: ({ init }) => {
        asked.push(JSON.parse(String(init?.body)).repositoryId);
        return new Response(null, { status: 500 });
      },
    });
    const router = renderRoute(CORE_WEB_PATHS.setupApps);
    await screen.findByText('Choose your apps');
    expect(screen.getByText('You can add or remove apps at any time.')).toBeDefined();
    const ticked = (name: RegExp) =>
      (screen.getByRole('checkbox', { name }) as HTMLInputElement).checked;
    expect([ticked(/Drive/), ticked(/Office/), ticked(/Google/)]).toEqual([true, false, false]);
    expect(screen.queryByText('Someone’s app')).toBeNull();

    fireEvent.click(screen.getByRole('checkbox', { name: /Mail/ }));
    press('Get started');

    await waitFor(() => expect(router.state.location.pathname).toBe(CORE_WEB_PATHS.home));
    expect(asked).toEqual(['repository-drive']);
    expect(await screen.findByText('Your server is ready')).toBeDefined();
  });

  it('is for who administers apps', async () => {
    stubFetch(signedIn(MEMBER));
    renderRoute(CORE_WEB_PATHS.setupApps);

    expect(await screen.findByText('You don’t have access')).toBeDefined();
  });
});

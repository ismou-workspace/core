import { fillPath } from '@ismou-workspace/contracts';
import {
  CORE_INTERACTION_PATHS,
  CORE_WEB_API_PATHS,
  type ConsentRequest,
} from '@ismou-workspace/core-contracts';
import { navigateToUrl } from '@ismou-workspace/web-kit';
import { type StubbedRoutes, stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';
import { policy, press } from '../../support/sign-in';

vi.mock('@ismou-workspace/web-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ismou-workspace/web-kit')>()),
  navigateToUrl: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.mocked(navigateToUrl).mockClear();
});

const PATH = fillPath(CORE_WEB_PATHS.consent, { uid: 'abc' });
const REQUEST_PATH = fillPath(CORE_INTERACTION_PATHS.consentRequest, { uid: 'abc' });
const ALLOW = fillPath(CORE_INTERACTION_PATHS.consent, { uid: 'abc' });
const DENY = fillPath(CORE_INTERACTION_PATHS.denial, { uid: 'abc' });

const DRIVE: ConsentRequest = {
  app: {
    kind: 'app',
    id: 'drive',
    name: 'Drive',
    description: null,
    url: 'https://drive.example.com',
    iconUrl: 'https://drive.example.com/icon.svg',
  },
  account: MEMBER.account,
  permissions: ['account:read', 'directory:read'],
  newPermissions: ['account:read', 'directory:read'],
  types: [],
  provides: [],
  apps: [],
};

const asks = (request: ConsentRequest): StubbedRoutes => ({
  ...signedIn(MEMBER),
  [`GET ${REQUEST_PATH}`]: () => Response.json(request),
});

const goesBack = (path: string) => ({
  [`POST ${path}`]: () => Response.json({ redirectTo: 'https://drive.example.com/back' }),
});

describe('ConsentPage', () => {
  it('shows the app, what it wants and who is signed in', async () => {
    stubFetch(asks(DRIVE));
    renderRoute(PATH);

    expect(await screen.findByText('Drive wants to access your account')).toBeDefined();
    expect(screen.getByText('drive.example.com')).toBeDefined();
    expect(screen.getByText(/Signed in as Alan Turing/)).toBeDefined();
    expect(screen.queryByText('Already allowed')).toBeNull();
    expect(screen.queryByText('New')).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(document.activeElement).toBe(document.body);
  });

  it('marks what is new and folds what was already allowed', async () => {
    stubFetch(asks({ ...DRIVE, newPermissions: ['directory:read'] }));
    renderRoute(PATH);

    expect(await screen.findByText('Drive needs more permissions')).toBeDefined();
    expect(screen.getByText('Already allowed')).toBeDefined();
    expect(screen.getAllByText('New')).toHaveLength(1);
  });

  it('names the device and the apps a phone calls', async () => {
    stubFetch(
      asks({
        ...DRIVE,
        app: {
          kind: 'native',
          id: 'ismou-mobile',
          name: 'Ismou for Android',
          description: null,
          device: 'Pixel 9',
        },
        permissions: [],
        newPermissions: [],
        apps: [
          {
            id: 'contacts',
            name: 'Contacts',
            description: null,
            iconUrl: 'https://contacts.example.com/icon.svg',
            permissions: ['directory:read'],
            newPermissions: ['directory:read'],
          },
        ],
      }),
    );
    renderRoute(PATH);

    expect(await screen.findByText(`On Pixel 9 · ${window.location.host}`)).toBeDefined();
    expect(screen.getByText('It uses these apps')).toBeDefined();
    expect(screen.getByRole('region', { name: 'Contacts' })).toBeDefined();
  });

  it.each([
    ['Allow', ALLOW, 'Drive now has access'],
    ['Deny', DENY, 'Access denied. Nothing was shared with Drive'],
  ])('%s says so and goes back to the app', async (button, path, message) => {
    stubFetch({ ...asks(DRIVE), ...goesBack(path) });
    renderRoute(PATH);
    await screen.findByText('Drive wants to access your account');

    press(button);

    expect(await screen.findByText(message)).toBeDefined();
    expect(navigateToUrl).toHaveBeenCalledWith('https://drive.example.com/back');
  });

  it('keeps the page when the answer is not saved', async () => {
    stubFetch({ ...asks(DRIVE), [`POST ${ALLOW}`]: () => new Response(null, { status: 500 }) });
    renderRoute(PATH);
    await screen.findByText('Drive wants to access your account');

    press('Allow');

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Couldn’t save your answer. Try again.',
    );
  });

  it('signs out to use another account, and comes back to the request', async () => {
    stubFetch({
      ...asks(DRIVE),
      ...policy('invitation'),
      ...signedIn(MEMBER),
      [`GET ${REQUEST_PATH}`]: () => Response.json(DRIVE),
      [`DELETE ${CORE_WEB_API_PATHS.currentSession}`]: () => new Response(null, { status: 204 }),
    });
    const router = renderRoute(PATH);
    await screen.findByText('Drive wants to access your account');

    press('Use another account');

    await waitFor(() => expect(router.state.location.pathname).toBe(CORE_WEB_PATHS.signIn));
    expect(router.state.location.search).toBe('?return_to=%2Finteraction%2Fabc');
  });

  it('says a request has expired', async () => {
    stubFetch({
      ...signedIn(MEMBER),
      [`GET ${REQUEST_PATH}`]: () => new Response(null, { status: 404 }),
    });
    renderRoute(PATH);

    expect(await screen.findByText('This request has expired')).toBeDefined();
    expect(screen.getByText('Start again from the app. No access was given.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Back to Ismou' })).toBeDefined();
  });
});

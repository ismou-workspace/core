import { fillPath } from '@ismou-workspace/contracts';
import {
  CORE_INTERACTION_PATHS,
  CORE_WEB_API_PATHS,
  type ConsentRequest,
} from '@ismou-workspace/core-contracts';
import { navigateToUrl } from '@ismou-workspace/web-kit';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { EVENT_TYPE, MEMBER } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';

vi.mock('@ismou-workspace/web-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ismou-workspace/web-kit')>()),
  navigateToUrl: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.mocked(navigateToUrl).mockClear();
});

const UID = 'interaction-1';

const REQUEST: ConsentRequest = {
  app: {
    kind: 'app',
    id: 'calendar',
    name: 'Calendar',
    description: null,
    url: 'http://calendar.test',
    iconUrl: 'http://calendar.test/.well-known/ismou/icon.svg',
  },
  account: MEMBER.account,
  permissions: ['account:read', 'calendar.event:read', 'calendar.event:write'],
  newPermissions: ['calendar.event:write'],
  types: [EVENT_TYPE],
  provides: [],
  apps: [],
};

const consentRoutes = (request: ConsentRequest = REQUEST) => ({
  [`GET ${fillPath(CORE_INTERACTION_PATHS.consentRequest, { uid: UID })}`]: () =>
    Response.json(request),
  [`POST ${fillPath(CORE_INTERACTION_PATHS.consent, { uid: UID })}`]: () =>
    Response.json({ redirectTo: 'http://core.test/oidc/auth/resume' }),
  [`POST ${fillPath(CORE_INTERACTION_PATHS.denial, { uid: UID })}`]: () =>
    Response.json({ redirectTo: 'http://core.test/oidc/auth/denied' }),
});

describe('ConsentPage', () => {
  it('shows the app, what it receives (new permissions marked) and who signs in', async () => {
    stubFetch(consentRoutes());
    renderRoute(fillPath(CORE_WEB_PATHS.consent, { uid: UID }));

    expect(await screen.findByText('Calendar would like to use your account to:')).toBeDefined();
    expect(screen.getByText('calendar.test')).toBeDefined();
    expect(screen.getByText('View profile')).toBeDefined();
    expect(screen.getAllByText('New')).toHaveLength(1);
    expect(screen.getByText(MEMBER.account.name)).toBeDefined();
  });

  it('shows an installed application without an address', async () => {
    stubFetch(
      consentRoutes({
        ...REQUEST,
        app: { kind: 'native', id: 'ismou-mobile', name: 'Ismou mobile', description: null },
      }),
    );
    renderRoute(fillPath(CORE_WEB_PATHS.consent, { uid: UID }));

    expect(
      await screen.findByText('Ismou mobile would like to use your account to:'),
    ).toBeDefined();
    expect(screen.getByText('Installed on your devices')).toBeDefined();
  });

  it('shows the apps an installed application calls, and what each receives', async () => {
    stubFetch(
      consentRoutes({
        ...REQUEST,
        app: { kind: 'native', id: 'ismou-mobile', name: 'Ismou mobile', description: null },
        permissions: ['account:read'],
        newPermissions: [],
        apps: [
          {
            id: 'assistant',
            name: 'Assistant',
            description: 'Answers questions.',
            iconUrl: 'http://assistant.test/.well-known/ismou/icon.svg',
            permissions: ['account:read', 'calendar.event:read', 'calendar.event:write'],
            newPermissions: ['calendar.event:write'],
          },
        ],
      }),
    );
    renderRoute(fillPath(CORE_WEB_PATHS.consent, { uid: UID }));

    const assistant = await screen.findByRole('region', { name: 'Assistant' });
    expect(
      within(assistant).getByText(
        'Ismou mobile works with Assistant, which would like to use your account to:',
      ),
    ).toBeDefined();
    expect(within(assistant).getByText('Answers questions.')).toBeDefined();
    const events = within(assistant).getByRole('region', { name: 'Events' });
    expect(within(events).getByText('Edit events')).toBeDefined();
    expect(within(events).getByText('New')).toBeDefined();
    // The client's own permissions are none new: none marked.
    expect(screen.getAllByText('New')).toHaveLength(1);
  });

  it('groups type permissions under their type, labelled by the type', async () => {
    stubFetch(consentRoutes());
    renderRoute(fillPath(CORE_WEB_PATHS.consent, { uid: UID }));

    const events = await screen.findByRole('region', { name: 'Events' });
    expect(within(events).getByText('View events')).toBeDefined();
    expect(within(events).getByText('See events and who takes part.')).toBeDefined();
    expect(within(events).getByText('Edit events')).toBeDefined();
    expect(within(events).getByText('New')).toBeDefined();
    // It only uses events: nothing says it stores them.
    expect(screen.queryByText(/can also store/)).toBeNull();
  });

  it('says when the app may also store the entities of a type it provides', async () => {
    stubFetch(consentRoutes({ ...REQUEST, provides: ['calendar.event'] }));
    renderRoute(fillPath(CORE_WEB_PATHS.consent, { uid: UID }));

    const events = await screen.findByRole('region', { name: 'Events' });
    expect(within(events).getByText('Calendar can also store your events')).toBeDefined();
  });

  it('reads the type in the language of the account', async () => {
    stubFetch({
      ...consentRoutes(),
      [`GET ${CORE_WEB_API_PATHS.currentSession}`]: () =>
        Response.json({ current: MEMBER, preferences: { locale: 'fr' } }),
    });
    renderRoute(fillPath(CORE_WEB_PATHS.consent, { uid: UID }));

    const events = await screen.findByRole('region', { name: 'Événements' });
    expect(within(events).getByText('Voir les événements')).toBeDefined();
  });

  it('allows every permission at once, then goes on', async () => {
    stubFetch(consentRoutes());
    renderRoute(fillPath(CORE_WEB_PATHS.consent, { uid: UID }));

    fireEvent.click(await screen.findByRole('button', { name: 'Allow' }));

    await waitFor(() =>
      expect(navigateToUrl).toHaveBeenCalledWith('http://core.test/oidc/auth/resume'),
    );
  });

  it('denies the app', async () => {
    stubFetch(consentRoutes());
    renderRoute(fillPath(CORE_WEB_PATHS.consent, { uid: UID }));

    fireEvent.click(await screen.findByRole('button', { name: 'Deny' }));

    await waitFor(() =>
      expect(navigateToUrl).toHaveBeenCalledWith('http://core.test/oidc/auth/denied'),
    );
  });

  it('says when the sign-in expired', async () => {
    stubFetch({
      [`GET ${fillPath(CORE_INTERACTION_PATHS.consentRequest, { uid: UID })}`]: () =>
        Response.json({ error: { message: 'This sign-in expired.' } }, { status: 404 }),
    });
    renderRoute(fillPath(CORE_WEB_PATHS.consent, { uid: UID }));

    expect(await screen.findByText('This sign-in expired.')).toBeDefined();
  });
});

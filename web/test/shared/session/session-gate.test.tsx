import { CORE_SETTINGS_PATHS } from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('SessionGate', () => {
  it('sends a signed-out browser to sign in, remembering where it was going', async () => {
    stubFetch({
      [`GET ${CORE_WEB_API_PATHS.currentSession}`]: () =>
        Response.json({ current: null, preferences: null }),
    });
    const router = renderRoute(`${CORE_WEB_PATHS.adminActivity}?from=drive`);

    await waitFor(() => expect(router.state.location.pathname).toBe(CORE_WEB_PATHS.signIn));
    expect(router.state.location.search).toBe(
      '?return_to=%2Fsettings%2Fadmin%2Factivity%3Ffrom%3Ddrive',
    );
  });

  it('draws the page for a signed-in account', async () => {
    stubFetch({
      ...signedIn(MEMBER),
      [`GET ${CORE_SETTINGS_PATHS.index}`]: () => Response.json({ apps: [] }),
    });
    renderRoute(CORE_WEB_PATHS.settingsApps);

    expect(await screen.findByRole('heading', { name: 'Apps' })).toBeDefined();
  });

  it('offers to try again when the session can not be read', async () => {
    stubFetch({
      [`GET ${CORE_WEB_API_PATHS.currentSession}`]: () => new Response(null, { status: 500 }),
    });
    renderRoute(CORE_WEB_PATHS.settings);

    expect(await screen.findByRole('button', { name: /try again|retry/i })).toBeDefined();
  });
});

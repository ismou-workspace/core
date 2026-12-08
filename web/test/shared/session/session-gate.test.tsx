import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, screen } from '@testing-library/react';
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
    const router = renderRoute(`${CORE_WEB_PATHS.accounts}?tab=all`);

    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeDefined();
    expect(router.state.location.pathname).toBe(CORE_WEB_PATHS.signIn);
    expect(router.state.location.search).toBe('?return_to=%2Fadmin%2Faccounts%3Ftab%3Dall');
  });

  it('shows the Account interface without administration to regular accounts', async () => {
    stubFetch(signedIn(MEMBER));
    renderRoute(CORE_WEB_PATHS.profile);

    expect(await screen.findByRole('heading', { name: 'Profile' })).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Users' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Enroll an app' })).toBeNull();
  });
});

import { DEFAULT_PREFERENCES } from '@ismou-workspace/contracts';
import { PASSWORD_RESET_API_PATHS } from '@ismou-workspace/core-contracts';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';
import { press, SIGNED_OUT, type } from '../../support/sign-in';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const LINK = `${CORE_WEB_PATHS.passwordReset}#abcdefghijklmnopqrstuvwxyz`;

const found = {
  [`POST ${PASSWORD_RESET_API_PATHS.lookup}`]: () =>
    Response.json({ email: 'alan@example.com', expiresAt: '2026-12-28T12:00:00.000Z' }),
};

describe('PasswordResetPage', () => {
  it('saves a new password, signs in and welcomes back', async () => {
    const fetchMock = stubFetch({
      ...signedIn(MEMBER),
      ...SIGNED_OUT,
      ...found,
      [`POST ${PASSWORD_RESET_API_PATHS.completion}`]: () =>
        Response.json({ current: MEMBER, preferences: DEFAULT_PREFERENCES }),
    });
    const router = renderRoute(LINK);
    await screen.findByText('For alan@example.com. Your devices will be signed out.');
    expect(screen.getByText('Choose a new password')).toBeDefined();

    type('Password', 'short');
    press('Save and sign in');
    expect(
      screen.getByText('Use at least 10 characters. A short sentence works well'),
    ).toBeDefined();

    type('Password', 'correct horse battery');
    press('Save and sign in');

    await waitFor(() => expect(router.state.location.pathname).toBe(CORE_WEB_PATHS.home));
    expect(await screen.findByText('Welcome back, Alan Turing')).toBeDefined();
    const sent = fetchMock.mock.calls.map(([url]) => String(url));
    expect(sent.every((url) => !url.includes('abcdefgh'))).toBe(true);
  });

  it('says a used or expired link no longer works', async () => {
    stubFetch({
      ...SIGNED_OUT,
      [`POST ${PASSWORD_RESET_API_PATHS.lookup}`]: () => new Response(null, { status: 404 }),
    });
    renderRoute(LINK);

    expect(await screen.findByText('This link no longer works')).toBeDefined();
    expect(
      screen.getByText('It lasts one hour and works once. Ask your administrator for a new one.'),
    ).toBeDefined();
  });

  it('says the same of an address without a token, asking nothing', async () => {
    stubFetch(SIGNED_OUT);
    renderRoute(CORE_WEB_PATHS.passwordReset);

    expect(await screen.findByText('This link no longer works')).toBeDefined();
  });
});

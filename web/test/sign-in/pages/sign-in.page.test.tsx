import { CORE_WEB_API_PATHS, type RegistrationPolicy } from '@ismou-workspace/core-contracts';
import { navigateToUrl } from '@ismou-workspace/web-kit';
import { type StubbedRoutes, stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { ADMINISTRATOR } from '../../support/fixtures';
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

/** Who may sign up, as the API says. */
function policy(mode: RegistrationPolicy['mode']): StubbedRoutes {
  return {
    [`GET ${CORE_WEB_API_PATHS.registrationPolicy}`]: () =>
      Response.json({ mode, invitation: null }),
  };
}

/** The page is loaded on demand: waits for it, then fills and submits the form. */
async function submitCredentials(email: string, password: string) {
  fireEvent.change(await screen.findByLabelText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

describe('SignInPage', () => {
  it('signs in and returns to the requested server route', async () => {
    const fetchMock = stubFetch({
      ...policy('open'),
      [`POST ${CORE_WEB_API_PATHS.sessions}`]: () =>
        Response.json({ current: ADMINISTRATOR, preferences: { locale: 'en' } }),
    });
    renderRoute(`${CORE_WEB_PATHS.signIn}?return_to=%2Finteraction%2Fabc`);

    await submitCredentials(' Ada@Example.com ', 'correct horse battery');

    await waitFor(() => expect(navigateToUrl).toHaveBeenCalledWith('/interaction/abc'));
    const signIn = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(signIn?.[1]?.body).toBe(
      JSON.stringify({ email: 'ada@example.com', password: 'correct horse battery' }),
    );
  });

  it('never leaves the origin, whatever the return path says', async () => {
    stubFetch({
      ...policy('open'),
      [`POST ${CORE_WEB_API_PATHS.sessions}`]: () =>
        Response.json({ current: ADMINISTRATOR, preferences: { locale: 'en' } }),
    });
    renderRoute(`${CORE_WEB_PATHS.signIn}?return_to=https%3A%2F%2Fevil.example%2Fphish`);

    await submitCredentials('ada@example.com', 'correct horse battery');

    await waitFor(() => expect(navigateToUrl).toHaveBeenCalledWith(CORE_WEB_PATHS.home));
  });

  it('shows the API error and stays on the page', async () => {
    stubFetch({
      ...policy('open'),
      [`POST ${CORE_WEB_API_PATHS.sessions}`]: () =>
        Response.json({ error: { message: 'Invalid email or password.' } }, { status: 401 }),
    });
    renderRoute(CORE_WEB_PATHS.signIn);

    await submitCredentials('ada@example.com', 'wrong password');

    expect(await screen.findByText('Invalid email or password.')).toBeDefined();
    expect(navigateToUrl).not.toHaveBeenCalled();
  });

  it('links to registration, keeping the return path', async () => {
    stubFetch(policy('open'));
    renderRoute(`${CORE_WEB_PATHS.signIn}?return_to=%2Finteraction%2Fabc`);

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeDefined();
    expect(screen.getByText("One password — that's it.")).toBeDefined();
    expect((await screen.findByRole('link', { name: 'Create one' })).getAttribute('href')).toBe(
      `${CORE_WEB_PATHS.register}?return_to=%2Finteraction%2Fabc`,
    );
  });

  it('validates the form before calling the API', async () => {
    const fetchMock = stubFetch(policy('open'));
    renderRoute(CORE_WEB_PATHS.signIn);

    await submitCredentials('not an email', '');

    expect(screen.getByText('Enter a valid email address.')).toBeDefined();
    expect(screen.getByText('Enter your password.')).toBeDefined();
    // Only the session, for the page's language: no sign-in attempt.
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toEqual([]);
  });

  it('hides the link to registration when sign-up is by invitation', async () => {
    const fetchMock = stubFetch(policy('invitation'));
    renderRoute(CORE_WEB_PATHS.signIn);

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeDefined();
    // The form shows while the policy loads: let it arrive.
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([url]) =>
          String(url).startsWith(CORE_WEB_API_PATHS.registrationPolicy),
        ),
      ).toBe(true),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole('link', { name: 'Create one' })).toBeNull();
  });

  it('sends the first visitor to create the administrator account, keeping the return path', async () => {
    stubFetch(policy('setup'));
    const router = renderRoute(`${CORE_WEB_PATHS.signIn}?return_to=%2Finteraction%2Fabc`);

    expect(
      await screen.findByRole('heading', { name: 'Welcome to Ismou Workspace' }),
    ).toBeDefined();
    expect(router.state.location.pathname).toBe(CORE_WEB_PATHS.register);
    expect(router.state.location.search).toBe('?return_to=%2Finteraction%2Fabc');
  });
});

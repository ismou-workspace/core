import { DEFAULT_PREFERENCES } from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { navigateToUrl } from '@ismou-workspace/web-kit';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';
import { policy, press, type } from '../../support/sign-in';

vi.mock('@ismou-workspace/web-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ismou-workspace/web-kit')>()),
  navigateToUrl: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.mocked(navigateToUrl).mockClear();
});

const answer = () => Response.json({ current: MEMBER, preferences: DEFAULT_PREFERENCES });

async function open(path: string = CORE_WEB_PATHS.signIn) {
  const router = renderRoute(path);
  await screen.findByText('Welcome back');
  return router;
}

function submit(email = 'alan@example.com', password = 'correct horse battery') {
  type('Email', email);
  type('Password', password);
  press('Sign in');
}

describe('SignInPage', () => {
  it('asks for what is missing or wrong, before asking the server', async () => {
    const fetchMock = stubFetch(policy('invitation'));
    await open();

    press('Sign in');
    expect(screen.getByText('Enter your email address')).toBeDefined();
    expect(screen.getByText('Enter your password')).toBeDefined();

    submit('alan', 'secret');
    expect(screen.getByText('Enter a valid email address')).toBeDefined();
    expect(fetchMock.mock.calls.every(([, init]) => init?.method !== 'POST')).toBe(true);
  });

  it('signs in, goes home and welcomes back', async () => {
    stubFetch({
      ...policy('invitation'),
      ...signedIn(MEMBER),
      [`GET ${CORE_WEB_API_PATHS.currentSession}`]: () =>
        Response.json({ current: null, preferences: null }),
      [`POST ${CORE_WEB_API_PATHS.sessions}`]: answer,
    });
    const router = await open();

    submit();

    await waitFor(() => expect(router.state.location.pathname).toBe(CORE_WEB_PATHS.home));
    expect(await screen.findByText('Welcome back, Alan Turing')).toBeDefined();
  });

  it('returns to a route the server answers', async () => {
    stubFetch({ ...policy('invitation'), [`POST ${CORE_WEB_API_PATHS.sessions}`]: answer });
    await open(`${CORE_WEB_PATHS.signIn}?return_to=%2Finteraction%2Fabc`);

    submit();

    await waitFor(() =>
      expect(navigateToUrl).toHaveBeenCalledWith(`${window.location.origin}/interaction/abc`),
    );
  });

  it.each([
    [() => new Response(null, { status: 401 }), 'Incorrect email or password.'],
    [
      () => new Response(null, { status: 429, headers: { 'retry-after': '240' } }),
      'Too many tries. Wait 4 minutes.',
    ],
    [() => new Response(null, { status: 500 }), 'Ismou isn’t responding. Try again'],
  ])('says why it did not sign in (%#)', async (refusal, message) => {
    stubFetch({ ...policy('invitation'), [`POST ${CORE_WEB_API_PATHS.sessions}`]: refusal });
    await open();

    submit();

    expect((await screen.findByRole('alert')).textContent).toBe(message);
  });

  it('says One moment while signing in', async () => {
    stubFetch({
      ...policy('invitation'),
      [`POST ${CORE_WEB_API_PATHS.sessions}`]: () => new Promise<Response>(() => {}),
    });
    await open();

    submit();

    expect(await screen.findByRole('button', { name: 'One moment…' })).toBeDefined();
  });

  it('says what to do about a forgotten password', async () => {
    stubFetch(policy('invitation'));
    await open();

    press('Forgot password?');

    expect(screen.getByText('Ask your administrator to send you a reset link.')).toBeDefined();
  });

  it('offers to create an account only while sign-up is open', async () => {
    stubFetch(policy('open'));
    await open();
    expect(screen.getByRole('link', { name: 'Create your account' })).toBeDefined();
  });

  it('warns about Caps Lock and shows the password on request', async () => {
    stubFetch(policy('invitation'));
    await open();

    const password = screen.getByLabelText('Password');
    fireEvent.keyDown(password, { key: 'A', modifierCapsLock: true });
    expect(screen.getByText('Caps Lock is on')).toBeDefined();

    press('Show the password');
    expect(screen.getByLabelText('Password').getAttribute('type')).toBe('text');
  });

  it('goes to the setup of a server with no account', async () => {
    stubFetch(policy('setup'));
    const router = renderRoute(CORE_WEB_PATHS.signIn);

    await waitFor(() => expect(router.state.location.pathname).toBe(CORE_WEB_PATHS.register));
  });

  it('sends a signed-in person home', async () => {
    stubFetch({ ...policy('open'), ...signedIn(MEMBER) });
    const router = renderRoute(CORE_WEB_PATHS.signIn);

    await waitFor(() => expect(router.state.location.pathname).toBe(CORE_WEB_PATHS.home));
  });

  it('offers to try again when the server is silent', async () => {
    stubFetch({
      ...policy('open'),
      [`GET ${CORE_WEB_API_PATHS.registrationPolicy}`]: () => new Response(null, { status: 500 }),
    });
    renderRoute(CORE_WEB_PATHS.signIn);

    expect(await screen.findByText('Ismou isn’t responding. Try again')).toBeDefined();
  });

  it('speaks French', async () => {
    stubFetch(policy('open'));
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['fr-FR']);
    renderRoute(CORE_WEB_PATHS.signIn);

    expect(await screen.findByText('Heureux de vous revoir')).toBeDefined();
    vi.restoreAllMocks();
  });
});
